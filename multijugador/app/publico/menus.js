// Menú de abajo a la derecha, como en un MMO: Equipo, Mochila, Pokédex, Mapa, Comercio, Amigos y Ajustes.
// Los botones llevan iconos de objetos de la ROM (datos/interfaz/objetos.png) y la tecla que los abre; cada
// panel es una ventana con su barra de título (publico/piezas.js y estilo.css). Las pantallas que son del juego
// (mochila, tienda, opciones y mapa) se dibujan en un lienzo con los marcos y las letras de la ROM.
// Lo que manda el servidor se revisa y se pone con textContent (nunca HTML).
import { limpiarNombre, resumenSalvajes, probEncuentro, lugaresDe } from './reglas.js';
import { ICONOS } from './combate.js';
import { NOMBRE_CORTO, CURVAS, curvaValida, describirNaturaleza } from './crecimiento.js';
import { PantallaMochila, minutos as minutosAmuleto } from './mochila.js';
import { PanelMercado } from './mercado.js';
import { PanelAdmin } from './admin.js';
import { PanelColiseo, ICONO_COLISEO } from './coliseo.js';
import { botonFicha, mostrarPerfil } from './fichas.js';
import { PanelCasino } from './casino.js';
import { PanelConcurso } from './concurso.js';
import { PanelBase } from './base.js';
import { PanelFrente } from './frente.js';
import { PanelPiezas } from './paneles.js';
import { PanelGuarderia } from './crianza.js';
import { el, boton, barraVentana, iconoPk, dibujoPk, tiposDe, barra, ranura } from './piezas.js';

const CLAVE_AJUSTES = 'quetzal-ajustes';
const REGIONES_DEX = { mayab: 'Mayab', hoenn: 'Hoenn', johto: 'Johto', kanto: 'Kanto' };
// Teclas libres en el mapa (las demás ya se usan: WASD, Z, X, T, M, E, R, V, F, Y/N...)
// Menú de abajo: Mochila, Pokédex, Mapa, Comercio, Amigos, Coliseo y Ajustes
export const BOTONES = [
  { id: 'mochila', nombre: 'Mochila', icono: 509, tecla: 'KeyB', letra: 'B' }, // Mochila Escape
  { id: 'pokedex', nombre: 'Pokédex', icono: 721, tecla: 'KeyP', letra: 'P' }, // Poké Radar
  { id: 'mapa', nombre: 'Mapa', icono: 713, tecla: 'KeyG', letra: 'G' }, // Mapa del pueblo
  { id: 'comercio', nombre: 'Comercio', icono: 796, tecla: 'KeyC', letra: 'C' }, // Cordón Unión
  { id: 'amigos', nombre: 'Amigos', icono: 725, tecla: 'KeyL', letra: 'L' }, // Memorín
  { id: 'coliseo', nombre: 'Isla Coliseo', icono: ICONO_COLISEO, tecla: 'KeyJ', letra: 'J' }, // la corona de laurel: torneos de la Isla Coliseo
  { id: 'ajustes', nombre: 'Ajustes', icono: 726, tecla: 'KeyO', letra: 'O' }, // Teachy TV
  { id: 'salir', nombre: 'Cambiar personaje', icono: 120, tecla: 'KeyI', letra: 'I' }, // Cuerda Huida: de vuelta al menú del principio
];
// El primero de la barra no es un panel: abre la ventana de tu equipo (acciones.abrirEquipo)
const BOTON_EQUIPO = { id: 'equipo', nombre: 'Equipo', icono: 1, letra: 'E' }; // Poké Ball
// Arriba a la derecha, solo: los Pokémon salvajes del lugar donde estás
const BOTON_ZONA = { id: 'salvajes', nombre: 'Pokémon de la zona', icono: 23, tecla: 'KeyH', letra: 'H' }; // Safari Ball
// Debajo, solo si llevas una y donde se puede usar: montarte en la BICI o bajarte (con el letrero siempre a la vista)
const BOTON_BICI = { id: 'bici', nombre: 'Subir a la BICI', icono: 706, letra: 'U' }; // en el agua honda, BUCEAR
const DICE_U = { bici: 'Subir a la BICI', baja: 'Bajar de la BICI', buceo: 'BUCEAR', sube: 'Salir a la superficie' };
const ICONO_BUCEO = 9; // Buceo Ball
// Al final de la barra, solo para los admins (el servidor lo dice en la bienvenida; servidor/admin.mjs)
const BOTON_ADMIN = { id: 'admin', nombre: 'Admin', icono: 4, tecla: 'KeyK', letra: 'K' }; // Master Ball
// Paneles sin botón: los abre el servidor (hablar con alguien de una tienda o del casino; la guardería, desde la Caja)
const OTROS = [{ id: 'tienda', nombre: 'Tienda' }, { id: 'casino', nombre: 'Casino' }, { id: 'guarderia', nombre: 'Guardería' },
  { id: 'paneles', nombre: 'Paneles' }, { id: 'concurso', nombre: 'Concurso' }, { id: 'base', nombre: 'Base secreta' },
  { id: 'frente', nombre: 'Frente Batalla' }];
const CON_TECLA = [...BOTONES, BOTON_ZONA, BOTON_ADMIN];
const panelDe = (id) => [...CON_TECLA, ...OTROS].find((b) => b.id === id);
// Cómo evoluciona (los métodos de la ROM, ver servidor/evoluciones.mjs): (parámetro, quién) => texto. quién.pk, .obj y .mov
// dan el nombre de un POKéMON, un objeto o un movimiento
const METODO_EVO = {
  4: (x) => `nivel ${x}`, 5: () => 'intercambio', 6: (x, q) => `intercambio con ${q.obj(x)}`, 7: (x, q) => `usando ${q.obj(x)}`,
  8: (x) => `nivel ${x} con más Ataque que Defensa`, 9: (x) => `nivel ${x} con Ataque y Defensa iguales`, 10: (x) => `nivel ${x} con más Defensa que Ataque`,
  13: (x) => `nivel ${x}`, 14: (x) => `aparece cuando evoluciona al nivel ${x}`, 16: (x) => `hembra, nivel ${x}`, 17: (x) => `macho, nivel ${x}`,
  23: (x, q) => `subir de nivel sabiendo ${q.mov(x)}`, 26: (x, q) => `macho, usando ${q.obj(x)}`, 27: (x, q) => `hembra, usando ${q.obj(x)}`,
  28: (x) => `nivel ${x} donde llueva`, 29: (x, q) => `subir de nivel con ${q.pk(x)} en el equipo`, 30: (x) => `nivel ${x} con un tipo Siniestro en el equipo`,
  31: (x, q) => `intercambio por ${q.pk(x)}`, 33: (x) => `nivel ${x}, según su naturaleza`, 34: (x) => `nivel ${x}, según su naturaleza`,
  41: (x, q) => `usando ${q.obj(x)} (o subir de nivel llevándolo)`, 42: (x) => `nivel ${x} donde haya niebla`, 43: (x) => `nivel ${x}, rara vez`,
  44: (x, q) => `subir de nivel sabiendo ${q.mov(x)}, rara vez`,
};
const MAX_LISTA = 100;
const ANCHO_GBA = 240; // los lienzos con cosas del juego van a pixeles del GBA (y se amplían sin suavizar)
const COL_VALOR = 120; // en Opciones, dónde empiezan los valores
const TINTA_ROM = [[98, 98, 98], [208, 208, 200]]; // texto gris con su sombra, como en las ventanas del juego
const ROJO_ROM = [[200, 72, 56], [232, 200, 184]]; // lo elegido

const entero = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
const texto = (v, max = 80) => (typeof v === 'string' ? v.slice(0, max) : '');
const ZONA = /^[a-z0-9-]{1,40}$/; // lugar de la historia ("chenku", "sacbe-7")
const zona = (v) => (typeof v === 'string' && ZONA.test(v) ? v : '');

async function json(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`no pude cargar ${url}`);
  return r.json();
}

export function leerAjustes() {
  try {
    const a = JSON.parse(localStorage.getItem(CLAVE_AJUSTES) || '{}');
    return { nombres: a?.nombres !== false };
  } catch { return { nombres: true }; }
}

export class MenusMMO {
  // barra: donde van los botones; zona: donde va el botón de los Pokémon de la zona (arriba a la derecha);
  // panel: la ventana; solicitud: el aviso de intercambio (no bloquea)
  // acciones: { mudo(), alternarMudo(), marco(), cambiarMarco(d), zoom(d), zoomActual(), pantallaCompleta(), cambioAjustes(a), abrirEquipo(), alAbrirPanel() }
  // contexto(): { mundo, yo, otros } del mapa; equipo(): el equipo actual (para ofrecer)
  // historia(): el estado de la historia de Mayab ({ activa, cap, titulo, objetivo, medallas, total }) o null
  // dibujo: { fuente, marcos, retrato() } del juego: las letras y los marcos de la ROM, y { img, sy } de tu personaje
  // equipables(): los objetos que se pueden llevar (para DAR en la mochila)
  constructor({ barra, zona = null, panel, solicitud, enviar, sonido, avisar, acciones, contexto, equipo, caja = () => [], alCerrar, historia = () => null, dibujo = null, equipables = () => [] }) {
    Object.assign(this, { barra, zona, panel, solicitud, enviar, sonido, avisar, acciones, contexto, equipo, caja, alCerrar, historia, dibujo, equipables });
    this.ajustes = leerAjustes();
    this.ventanas = acciones.ventanas;
    this.paneles = new Map();
    this.relojes = new Map();
    this.datos = null; // especies, habilidades, objetos (para la Pokédex y el comercio)
    this.dex = { vistos: new Set(), atrapados: new Set() };
    this.conectados = [];
    this.amigos = null;
    this.trato = null; // intercambio abierto
    this.pedidos = new Map(); // id -> { nombre, hasta }

    this.esAdmin = false;
    this.panelAdmin = new PanelAdmin({
      enviar: (m) => this.enviar(m), datos: () => this.datos, yo: () => this.contexto().yo?.id, nota: (t, e) => this.nota(t, e, 'admin'),
    });
    // el comercio (tecla C): un tablón de ofertas en medio de la pantalla
    this.mercado = new PanelMercado({
      enviar: (m) => this.enviar(m), sonido: this.sonido, datos: () => this.datos,
      repintar: () => { this.pintar('comercio'); }, nota: (t, e) => this.nota(t, e, 'comercio'),
    });
    // la Isla Coliseo (tecla J): la llave del torneo en vivo, inscribirse y el salón de campeones (publico/coliseo.js)
    this.coliseo = new PanelColiseo({
      enviar: (m) => this.enviar(m), sonido: this.sonido, equipo: () => this.equipo() ?? [], nombreEspecie: (sp) => this.nombreEspecie(sp),
      retrato: (p) => this.dibujo?.retratoDe?.(p) ?? null, repintar: () => this.repintarColiseo(), nota: (t, e) => this.nota(t, e, 'coliseo'),
    });
    this.piezas = new PanelPiezas({ enviar: (m) => this.enviar(m), sonido: this.sonido, repintar: () => { if (this.abierta('paneles')) this.pintar('paneles'); }, cerrar: () => this.cerrar('paneles') });
    this.casino = new PanelCasino({ datos: () => this.datos, enviar: (m) => this.enviar(m), sonido: this.sonido, repintar: () => { if (this.abierta('casino')) this.pintar('casino'); } });
    this.concurso = new PanelConcurso({
      enviar: (m) => this.enviar(m), sonido: this.sonido, repintar: () => { if (this.abierta('concurso')) this.pintar('concurso'); },
      cerrar: () => this.cerrar('concurso'), nombreObjeto: (o) => this.datos?.objetos?.[o]?.n ?? `BAYA ${o}`,
    });
    this.base = new PanelBase({ enviar: (m) => this.enviar(m), sonido: this.sonido, repintar: () => { if (this.abierta('base')) this.pintar('base'); }, mundo: () => this.contexto()?.mundo });
    this.frente = new PanelFrente({ enviar: (m) => this.enviar(m), sonido: this.sonido, repintar: () => { if (this.abierta('frente')) this.pintar('frente'); } });
    this.guarderia = new PanelGuarderia({ enviar: (m) => this.enviar(m), equipo: () => this.equipo() ?? [], caja, nombre: (sp) => this.nombreEspecie(sp) });
    this.construirBarra();
  }


  get abierto() { return [...this.paneles.values()].some(v => !v.hidden); }
  abierta(id) { return this.paneles.get(id)?.hidden === false; }

  crearPanel(id) {
    const def = panelDe(id);
    const panel = this.paneles.size ? el('section') : this.panel;
    panel.hidden = true;
    panel.id = 'panel-' + id;
    panel.className = 'panel-mmo ventana v-' + id;
    panel.setAttribute('aria-label', def.nombre);
    const estado = el('p', 'estado-mmo');
    estado.setAttribute('role', 'status');
    panel.append(barraVentana(def.nombre, () => this.cerrar(id)), el('div','cuerpo-mmo cuerpo-' + id), estado);
    if (!panel.isConnected) this.barra.parentElement.append(panel);
    this.ventanas.registrar(panel,id);
    this.paneles.set(id,panel);
    return panel;
  }

  mostrar(visible) {
    this.barra.hidden = !visible;
    if (this.zona) this.zona.hidden = !visible;
    if (!visible) { this.cerrar(); this.pedidos.clear(); this.pintarSolicitud(); this.trato = null; }
  }

  // ---------------------------------------------------------------- botones

  // El botón de la tecla U: lo que hará aquí (DICE_U: la BICI, si llevas una, o BUCEAR), o null si nada
  ponerBotonU(que) {
    const b = this.botonBici;
    if (!b || que === this.botonU) return;
    this.botonU = que;
    b.hidden = !que;
    if (!que) return;
    b.setAttribute('aria-pressed', String(que === 'baja'));
    const texto = DICE_U[que];
    this.iconoU?.(que === 'buceo' || que === 'sube' ? ICONO_BUCEO : BOTON_BICI.icono);
    b.querySelector('.etiqueta-mmo').textContent = texto;
    b.setAttribute('aria-label', `${texto} (tecla U)`);
  }

  construirBarra() {
    this.botones = new Map();
    const lienzos = [];
    for (const b of [BOTON_EQUIPO, ...BOTONES, BOTON_ADMIN, ...(this.zona ? [BOTON_ZONA, BOTON_BICI] : [])]) {
      const esPanel = b !== BOTON_EQUIPO && b !== BOTON_BICI;
      const x = boton('', () => {
        this.sonido.activar?.();
        x.blur(); // que el espacio y Enter sigan siendo del juego
        if (esPanel) this.alternar(b.id); else if (b === BOTON_BICI) this.acciones.bici?.(); else this.acciones.abrirEquipo?.();
      }, 'boton-mmo');
      x.setAttribute('aria-label', `${b.nombre} (tecla ${b.letra})`);
      if (esPanel) x.setAttribute('aria-pressed', 'false');
      const c = el('canvas', 'icono-mmo');
      c.width = ICONOS.tam; c.height = ICONOS.tam;
      c.setAttribute('aria-hidden', 'true');
      lienzos.push([c, b.icono]);
      const tecla = el('span', 'tecla-mmo', b.letra);
      tecla.setAttribute('aria-hidden', 'true');
      x.append(c, tecla, el('span', 'etiqueta-mmo', b.nombre));
      if (esPanel) this.botones.set(b.id, x);
      if (b === BOTON_ADMIN) x.hidden = !this.esAdmin;
      if (b === BOTON_BICI) { x.hidden = true; x.classList.add('boton-bici'); this.botonBici = x; }
      (b === BOTON_ZONA || b === BOTON_BICI ? this.zona : this.barra).append(x);
    }
    const img = new Image();
    img.onload = () => {
      const poner = (c, id) => {
        const t = ICONOS.tam, g = c.getContext('2d');
        g.imageSmoothingEnabled = false;
        g.clearRect(0, 0, t, t);
        g.drawImage(img, (id % ICONOS.porFila) * t, Math.floor(id / ICONOS.porFila) * t, t, t, 0, 0, t, t);
      };
      for (const [c, id] of lienzos) poner(c, id);
      const c = this.botonBici?.querySelector('.icono-mmo');
      if (c) this.iconoU = (id) => poner(c, id);
    };
    img.src = ICONOS.ruta;
  }

  // El servidor dice si eres admin (en cada bienvenida)
  ponerAdmin(si) {
    this.esAdmin = si === true;
    const b = this.botones?.get('admin');
    if (b) b.hidden = !this.esAdmin;
    if (!this.esAdmin) this.cerrar('admin');
  }

  // Las teclas de los paneles que puedes abrir ahora
  conTecla(code) {
    return CON_TECLA.find((x) => x.tecla === code && (x !== BOTON_ZONA || this.zona) && (x !== BOTON_ADMIN || this.esAdmin));
  }

  alternar(id) {
    const panel = this.paneles.get(id);
    if (panel && panel === this.ventanas.activa) this.cerrar(id);
    else this.abrir(id);
  }

  abrir(id) {
    if (!panelDe(id) || (id === 'admin' && !this.esAdmin)) return;
    const panel = this.paneles.get(id) ?? this.crearPanel(id);
    if (!panel.hidden) {
      this.ventanas.mostrar(panel);
      return;
    }
    this.botones.get(id)?.setAttribute('aria-pressed','true');
    this.sonido.efecto('ventana');
    this.pintar(id, true);
    this.ventanas.mostrar(panel);
    if (id === 'pokedex' || id === 'salvajes') {
      this.enviar({ t:'dex' });
      this.cargarDatos().then(() => this.pintar(id)).catch(() => {});
    }
    if (id === 'comercio') {
      if (!this.trato) this.mercado.abrir();
      this.cargarDatos().then(() => this.pintar(id)).catch(() => {});
    }
    if (id === 'amigos') this.enviar({ t:'amigos' });
    if (id === 'casino') this.cargarDatos().catch(() => {});
    if (id === 'coliseo') {
      this.enviar({ t:'coliseo' });
      this.cargarDatos().then(() => this.repintarColiseo()).catch(() => {});
    }
    if (id === 'mapa') {
      this.enviar({ t: 'vuelo' }); // a dónde se puede volar
      this.relojes.set(id, setInterval(() => this.pintarRegionLienzo(), 250));
    }
    if (id === 'ajustes') this.relojes.set(id, setInterval(() => this.pintarOpciones(), 1000));
    if (id === 'admin') {
      this.panelAdmin.abrir();
      this.cargarDatos().then(() => this.abierta(id) && this.panelAdmin.listas()).catch(() => {});
    }
  }

  cerrar(id) {
    if (!id) {
      for (const k of this.paneles.keys()) this.cerrar(k);
      return;
    }
    if (!this.abierta(id)) return;
    if (id === 'concurso') {
      if (this.concurso.ocupado) { this.nota(this.concurso.f && this.concurso.fase !== 'gira' ? 'Termina el concurso, o pulsa Abandonar.' : 'La licuadora está girando.', true, id); return; }
      this.concurso.alCerrar();
    }
    clearInterval(this.relojes.get(id));
    this.relojes.delete(id);
    if (id === 'comercio') this.mercado.cerrar();
    if (id === 'casino') this.casino.parar();
    if (id === 'admin') this.panelAdmin.cerrar();
    const panel = this.paneles.get(id);
    panel.hidden = true;
    panel.querySelector('.estado-mmo').textContent = '';
    this.botones.get(id)?.setAttribute('aria-pressed','false');
    this.alCerrar?.();
  }

  teclaGlobal(e) {
    const b = this.conTecla(e.code);
    if (!b) return false;
    this.alternar(b.id);
    return true;
  }

  tecla(e,id) {
    if (!this.abierta(id)) return false;
    if (e.code === 'Escape') { this.cerrar(id); return true; }
    if (id === 'concurso') return this.concurso.tecla(e);
    if (id === 'ajustes') return this.teclaOpciones(e);
    if (id === 'mochila') return this.pantallaMochila.tecla(e);
    if (id === 'tienda') return this.tienda.tecla(e);
    return false;
  }

  // ---------------------------------------------------------------- datos

  cargarDatos() {
    if (!this.cargando) {
      this.cargando = Promise.all([...['especies', 'habilidades', 'objetos', 'movimientos'].map((n) => json(`/datos/combate/${n}.json`)),
        json('/datos/habitat.json').catch(() => null)]) // dónde sale cada uno (si el extractor ya lo armó)
        .then(([especies, habilidades, objetos, movimientos, habitat]) => {
          // una entrada por número de la Pokédex nacional (las formas comparten número)
          const porNum = new Map();
          const previa = new Map(); // de quién evoluciona
          especies.forEach((e, i) => {
            if (!e || typeof e.n !== 'string' || !entero(e.num, 1, 2047)) return;
            if (!porNum.has(e.num)) porNum.set(e.num, []);
            porNum.get(e.num).push(i);
            for (const ev of Array.isArray(e.ev) ? e.ev : []) if (entero(ev?.[2], 1, 4095) && !previa.has(ev[2])) previa.set(ev[2], i);
          });
          const nums = [...porNum.keys()].sort((a, b) => a - b);
          this.datos = { especies, habilidades, objetos, movimientos, porNum, nums, previa, habitat };
        })
        .catch((e) => { this.cargando = null; throw e; });
    }
    return this.cargando;
  }

  nombreEspecie(i) { return texto(this.datos?.especies[i]?.n, 24) || `#${i}`; }

  // ---------------------------------------------------------------- mensajes del servidor

  recibir(m) {
    switch (m.t) {
      case 'dex': {
        const lista = (v) => new Set((Array.isArray(v) ? v : []).filter((x) => entero(x, 1, 2047)).slice(0, 2048));
        this.dex = { vistos: lista(m.vistos), atrapados: lista(m.atrapados) };
        this.pintar('pokedex');
        this.pintar('salvajes');
        return true;
      }
      case 'conectados': {
        this.conectados = (Array.isArray(m.lista) ? m.lista : []).slice(0, MAX_LISTA).map((o) => ({
          id: entero(o?.id, 1, 2 ** 31) ? o.id : 0, nombre: limpiarNombre(o?.nombre), lugar: texto(o?.lugar, 40),
          cuenta: o?.cuenta === true, pelea: o?.pelea === true,
        })).filter((o) => o.id && o.nombre);
        this.pintar('comercio');
        return true;
      }
      case 'perfil':
        this.cargarDatos().then(() => {
          if (this.abierta('amigos')) mostrarPerfil(m, this.datos);
        }).catch(() => this.nota('No se pudo mostrar el perfil.', true, 'amigos'));
        return true;
      case 'amigos': {
        const nombres = (v) => (Array.isArray(v) ? v : []).map(limpiarNombre).filter(Boolean).slice(0, MAX_LISTA);
        this.amigos = {
          invitado: m.invitado === true,
          amigos: (Array.isArray(m.amigos) ? m.amigos : []).slice(0, MAX_LISTA).map((a) => ({
            nombre: limpiarNombre(a?.nombre), conectado: a?.conectado === true, id: entero(a?.id, 1, 2 ** 31) ? a.id : 0, lugar: texto(a?.lugar, 40),
          })).filter((a) => a.nombre),
          solicitudes: nombres(m.solicitudes), enviadas: nombres(m.enviadas), otros: nombres(m.otros),
        };
        this.pintar('amigos');
        return true;
      }
      case 'paneles': // los de las RUINAS ALFA
        if (this.piezas.recibir(m)) { this.abrir('paneles'); this.pintar('paneles'); }
        return true;
      case 'casino':
        if (this.casino.recibir(m)) this.abrir('casino');
        this.pintar('casino');
        return true;
      case 'concurso': case 'licua': {
        const abre = this.concurso.recibir(m);
        if (abre === false) { this.cerrar('concurso'); return true; }
        if (abre) { this.abrir('concurso'); this.cargarDatos().then(() => { if (this.concurso.fase === 'elige') this.pintar('concurso'); }).catch(() => {}); }
        if (abre) this.pintar('concurso');
        return true;
      }
      case 'base': {
        const abre = this.base.recibir(m);
        if (abre === false) this.cerrar('base');
        else { if (abre) this.abrir('base'); if (this.abierta('base')) this.pintar('base'); }
        return true;
      }
      case 'frente': {
        const abre = this.frente.recibir(m);
        if (abre === false) this.cerrar('frente');
        else { if (abre) this.abrir('frente'); if (this.abierta('frente')) this.pintar('frente'); }
        return true;
      }
      case 'guarderia':
        this.guarderia.recibir(m);
        if (m.abrir === true) { this.abrir('guarderia'); this.cargarDatos().then(() => this.pintar('guarderia')).catch(() => {}); }
        this.pintar('guarderia');
        return true;
      case 'vuelo':
        this.vuelo = {
          puede: m.puede === true, motivo: texto(m.motivo, 160),
          lugares: (Array.isArray(m.lugares) ? m.lugares : []).slice(0, MAX_LISTA)
            .map((l) => ({ lugar: zona(l?.lugar), nombre: texto(l?.nombre, 40), mapa: texto(l?.mapa, 9) })).filter((l) => l.lugar && l.nombre),
        };
        this.pintarVuelo();
        return true;
      case 'coliseo':
        this.coliseo.recibir(m);
        this.repintarColiseo();
        return true;
      case 'mercado':
        if (this.mercado.recibir(m) && this.abierta('comercio') && !this.trato) this.pintar('comercio');
        else if (this.abierta('comercio') && !this.trato) this.mercado.pintarResumen();
        return true;
      case 'trato_pide': {
        const nombre = limpiarNombre(m.nombre);
        if (!nombre || !entero(m.id, 1, 2 ** 31)) return true;
        this.pedidos.set(m.id, { nombre, hasta: Date.now() + 60000 });
        this.pintarSolicitud();
        this.sonido.efecto('conexion');
        return true;
      }
      case 'trato': {
        const estado = ['abierto', 'hecho', 'cerrado'].includes(m.estado) ? m.estado : 'cerrado';
        const nota = texto(m.texto, 160);
        if (estado !== 'abierto') {
          this.trato = null;
          this.notaComercio = nota;
          this.pintar('comercio');
          return true;
        }
        const lado = m.lado === 1 ? 1 : 0;
        const ofertas = (Array.isArray(m.ofertas) ? m.ofertas : [null, null]).slice(0, 2).map(o => {
          const de = o?.de === 'caja' ? 'caja' : 'equipo';
          if (!o || !entero(o.i, 0, de === 'caja' ? 119 : 5)) return null;
          return { i: o.i, de, set: o.set && typeof o.set === 'object' ? o.set : null };
        });
        this.trato = {
          con: { id: entero(m.con?.id, 1, 2 ** 31) ? m.con.id : 0, nombre: limpiarNombre(m.con?.nombre) || '?' },
          lado, ofertas, ok: (Array.isArray(m.ok) ? m.ok : []).slice(0, 2).map((x) => x === true),
        };
        this.notaComercio = nota;
        this.pedidos.clear();
        this.pintarSolicitud();
        if (!this.abierta('comercio')) this.abrir('comercio');
        else this.pintar('comercio');
        this.cargarDatos().then(() => this.abierta('comercio') && this.pintar('comercio')).catch(() => {});
        return true;
      }
      case 'admin':
        if (this.abierta('admin')) this.panelAdmin.recibir(m);
        else if (typeof m.texto === 'string' && m.texto) this.avisar?.(texto(m.texto, 160));
        return true;
      case 'error':
        if (['trato', 'amigo', 'invitado', 'mercado', 'admin', 'coliseo'].includes(m.codigo) && this.abierto) {
          this.nota(texto(m.texto, 160), true);
          return false; // el juego también lo avisa
        }
        return false;
      default: return false;
    }
  }

  nota(t, error = false, id = this.ventanas.activa?.dataset.ventana) {
    const estado = this.paneles.get(id)?.querySelector('.estado-mmo');
    if (!estado) return;
    estado.textContent = t;
    estado.classList.toggle('error', error);
  }

  // ---------------------------------------------------------------- solicitud de intercambio (sin bloquear)

  pintarSolicitud() {
    const ahora = Date.now();
    for (const [id, p] of this.pedidos) if (p.hasta < ahora) this.pedidos.delete(id);
    const r = this.solicitud;
    if (!this.pedidos.size) { r.hidden = true; r.replaceChildren(); return; }
    const [id, p] = [...this.pedidos][0];
    r.replaceChildren(
      el('p', null, `${p.nombre} quiere intercambiar Pokémon contigo.`),
      boton('Aceptar', () => { this.pedidos.delete(id); this.enviar({ t: 'trato_responder', id, si: true }); this.pintarSolicitud(); }),
      boton('No, gracias', () => { this.pedidos.delete(id); this.enviar({ t: 'trato_responder', id, si: false }); this.pintarSolicitud(); }, 'secundario'),
    );
    r.hidden = false;
    clearTimeout(this.caduca);
    this.caduca = setTimeout(() => this.pintarSolicitud(), Math.max(500, p.hasta - ahora + 50));
  }

  // ---------------------------------------------------------------- paneles

  pintar(id, inicial = false) {
    if (!inicial && !this.abierta(id)) return;
    const panel = this.paneles.get(id);
    const cuerpo = panel.querySelector('.cuerpo-mmo');
    const y = inicial ? 0 : cuerpo.scrollTop;
    cuerpo.replaceChildren();
    this['pintar_' + id](cuerpo);
    cuerpo.scrollTop = y;
  }

  // ---- Admin (K): publico/admin.js
  pintar_admin(c) { this.panelAdmin.pintar(c); }

  // ---- Mochila (B) y tiendas: una pantalla del juego (publico/mochila.js)
  crearMochila(id) {
    const vista = new PantallaMochila({
      fuente: this.dibujo?.fuente, marcos: this.dibujo?.marcos, marco: () => this.acciones.marco(), sonido: this.sonido, enviar: this.enviar,
      datos: () => this.datos, equipo: () => this.equipo() ?? [], equipables: () => this.equipables(),
    });
    vista.alCerrar = () => this.cerrar(id);
    return vista;
  }

  get pantallaMochila() { return this.pm ??= this.crearMochila('mochila'); }

  recibirMochila(m) {
    this.pantallaMochila.ponerEstado(m);
    this.tienda?.ponerEstado(m);
  }

  abrirTienda(m) {
    this.tienda ??= this.crearMochila('tienda');
    this.tienda.abrirTienda(m);
    this.abrir('tienda');
  }

  pintar_mochila(c) {
    this.pantallaMochila.abrirMochila();
    c.append(this.pantallaMochila.crearLienzo('opciones-rom'));
    this.cargarDatos().then(() => this.pantallaMochila.pintar()).catch(() => {});
  }

  pintar_tienda(c) {
    c.append(this.tienda.crearLienzo('opciones-rom'));
    this.cargarDatos().then(() => this.tienda.pintar()).catch(() => {});
  }

  // ---- Ajustes: como la pantalla de OPCIONES del juego (marco y letras de la ROM). Flechas arriba y abajo eligen,
  // izquierda y derecha cambian; con el ratón, clic en el valor (en las barras, en la rayita que quieras).
  opcionesAjustes() {
    const a = this.acciones, son = this.sonido;
    const barra = (tipo) => ({ barra: true, valor: () => son.volumen?.[tipo] ?? 10, cambiar: (d) => son.ponerVolumen?.(tipo, (son.volumen?.[tipo] ?? 10) + d), poner: (v) => son.ponerVolumen?.(tipo, v) });
    const siNo = (valor, alternar) => ({ siNo: true, valor, cambiar: () => alternar(), poner: (v) => { if (v !== valor()) alternar(); } });
    return [
      { id: 'musica', nombre: 'Música', ...barra('musica') },
      { id: 'efectos', nombre: 'Efectos', ...barra('efectos') },
      { id: 'sonido', nombre: 'Sonido (M)', ...siNo(() => !a.mudo(), () => a.alternarMudo()) },
      { id: 'marco', nombre: 'Marco', valor: () => `TIPO ${a.marco() + 1}`, cambiar: (d) => a.cambiarMarco(d) },
      { id: 'nombres', nombre: 'Nombres', ...siNo(() => this.ajustes.nombres, () => this.cambiarNombres()) },
      { id: 'vista', nombre: 'Vista (+ / −)', valor: () => { const z = a.zoomActual?.() ?? 0; return z > 0 ? `+${z}` : String(z); }, cambiar: (d) => a.zoom(d) },
      { id: 'completa', nombre: 'Pantalla (F)', siNo: true, textos: ['COMPLETA', 'VENTANA'], valor: a.completa, cambiar: () => a.pantallaCompleta(), poner: (v) => { if (v !== a.completa()) a.pantallaCompleta(); } },
    ];
  }

  cambiarNombres() {
    this.ajustes.nombres = !this.ajustes.nombres;
    try { localStorage.setItem(CLAVE_AJUSTES, JSON.stringify(this.ajustes)); } catch { /* sin almacenamiento */ }
    this.acciones.cambioAjustes?.(this.ajustes);
  }

  pintar_ajustes(c) {
    this.filaAjuste = Math.min(this.filaAjuste ?? 0, this.opcionesAjustes().length - 1);
    const lienzo = el('canvas', 'opciones-rom');
    lienzo.width = ANCHO_GBA;
    lienzo.height = 24 + 16 + this.opcionesAjustes().length * 16;
    lienzo.tabIndex = 0;
    lienzo.setAttribute('role', 'application');
    lienzo.setAttribute('aria-label', 'Opciones: flechas arriba y abajo para elegir, izquierda y derecha para cambiar');
    lienzo.addEventListener('click', (e) => {
      const r = lienzo.getBoundingClientRect();
      if (!r.width) return;
      const x = (e.clientX - r.left) / r.width * lienzo.width, y = (e.clientY - r.top) / r.height * lienzo.height;
      const i = Math.floor((y - 32) / 16), op = this.opcionesAjustes()[i];
      if (!op) return;
      this.filaAjuste = i;
      if (x >= COL_VALOR) {
        if (op.barra) op.poner(Math.max(0, Math.min(10, Math.floor((x - COL_VALOR) / 7) + 1)));
        else if (op.siNo) op.poner(x < COL_VALOR + 40);
        else op.cambiar(x < COL_VALOR + 40 ? -1 : 1);
        this.sonido.efecto('seleccion');
      }
      this.pintarOpciones();
    });
    const ayuda = el('div', 'controles');
    if (document.body.classList.contains('con-mando')) {
      for (const [tecla, para] of [
        ['Cruceta', 'Mantén y desliza para caminar o elegir'], ['A', 'Hablar y aceptar'], ['B', 'Volver o cancelar'],
        ['Correr', 'Activar o desactivar la carrera (también en el agua)'], ['Botón de la bici', 'Subir o bajar de la BICI (arriba a la derecha, si llevas una)'], ['Menú', 'Abrir equipo, mochila y otras ventanas'],
        ['Chat', 'Escribir un mensaje'], ['Retar', 'Desafiar al jugador más cercano'],
        ['Pelea', 'Ver una pelea cercana o volver a la tuya'], ['Especial', 'Cambiar la acción especial en combate'],
        ['Pantalla', 'Entrar en pantalla completa'], ['Salir', 'Volver a la vista del navegador'],
      ]) ayuda.append(el('span', 'tecla', tecla), el('span', 'para', para));
    }
    for (const [tecla, para] of [
      ['WASD / Flechas', 'Caminar, o elegir en la ventana activa (toca el mapa para volver a caminar)'], ['Shift / X', 'Activar o desactivar la carrera (en el agua, nadar más rápido)'], ['U', 'Subir o bajar de la BICI'], ['Z / Espacio', 'Hablar, leer y aceptar'], ['T / Enter', 'Chatear'],
      ['E', 'Tu equipo'], ...CON_TECLA.filter((b) => b !== BOTON_ADMIN || this.esAdmin).map((b) => [b.letra, b.nombre]), ['R', 'Retar a quien tienes enfrente'], ['V', 'Mirar una pelea'],
      ['Q', 'Minimizar o restaurar la historia'], ['Arrastrar título', 'Mover ventana'], ['Esc', 'Cerrar ventana activa'], ['M', 'Sonido'], ['+ / -', 'Acercar o alejar'], ['F', 'Pantalla completa'],
    ]) ayuda.append(el('span', 'tecla', tecla), el('span', 'para', para));
    this.lienzoOpciones = lienzo;
    c.append(lienzo, el('h3', 'titulo-seccion', 'Controles'), ayuda);
    this.pintarOpciones();
  }

  // Tecla con Ajustes abierto: true si la usó
  teclaOpciones(e) {
    const lista = this.opcionesAjustes(), dir = { ArrowDown: 1, KeyS: 1, ArrowUp: 2, KeyW: 2, ArrowLeft: 3, KeyA: 3, ArrowRight: 4, KeyD: 4 }[e.code];
    const op = lista[this.filaAjuste ?? 0];
    if (dir === 1 || dir === 2) this.filaAjuste = ((this.filaAjuste ?? 0) + (dir === 1 ? 1 : -1) + lista.length) % lista.length;
    else if (dir === 3 || dir === 4) op?.cambiar(dir === 3 ? -1 : 1);
    else if ((e.code === 'KeyZ' || e.code === 'Space' || e.code === 'Enter') && op?.siNo) op.cambiar();
    else return false;
    this.sonido.efecto('seleccion');
    this.pintarOpciones();
    return true;
  }

  pintarOpciones() {
    const lienzo = this.lienzoOpciones, d = this.dibujo;
    if (!lienzo?.isConnected) return;
    const g = lienzo.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, lienzo.width, lienzo.height);
    const f = d?.fuente, marcos = d?.marcos, k = this.acciones.marco();
    if (!f?.listo || !marcos?.listo) { g.fillStyle = '#f8f8f8'; g.fillRect(0, 0, lienzo.width, lienzo.height); }
    else {
      marcos.dibujar(g, k, 0, 0, lienzo.width, 24);
      marcos.dibujar(g, k, 0, 24, lienzo.width, lienzo.height - 24);
    }
    const escribir = (t, x, y, colores = TINTA_ROM) => {
      if (f?.listo) f.escribir(g, t, x, y, { colores });
      else { g.fillStyle = `rgb(${colores[0].join(',')})`; g.font = '10px sans-serif'; g.textBaseline = 'top'; g.fillText(t, x, y + 2); }
    };
    escribir('OPCIONES', 8, 4);
    this.opcionesAjustes().forEach((op, i) => {
      const y = 32 + i * 16;
      if (i === this.filaAjuste) { g.fillStyle = 'rgba(80, 120, 232, 0.16)'; g.fillRect(8, y, lienzo.width - 16, 16); escribir('▶', 9, y, ROJO_ROM); }
      escribir(op.nombre, 18, y);
      if (op.barra) { // diez rayitas, como una barra del juego
        const v = op.valor();
        for (let n = 0; n < 10; n++) {
          const x = COL_VALOR + n * 7;
          g.fillStyle = '#404048'; g.fillRect(x, y + 3, 6, 10);
          g.fillStyle = n < v ? (n < 7 ? '#48c068' : n < 9 ? '#f0b030' : '#e05038') : '#d8d8d0';
          g.fillRect(x + 1, y + 4, 4, 8);
        }
        escribir(String(v), COL_VALOR + 74, y, ROJO_ROM);
      } else if (op.siNo) {
        const [si, no] = op.textos ?? ['SÍ', 'NO'], v = op.valor();
        escribir(si, COL_VALOR, y, v ? ROJO_ROM : TINTA_ROM);
        escribir(no, COL_VALOR + 52, y, v ? TINTA_ROM : ROJO_ROM);
      } else {
        escribir('', COL_VALOR, y, ROJO_ROM);
        escribir(op.valor(), COL_VALOR + 14, y, ROJO_ROM);
        escribir('', COL_VALOR + 72, y, ROJO_ROM);
      }
    });
  }

  // Cambiaste de mapa: si está abierto el panel de la zona, que enseñe la nueva
  cambioDeMapa() {
    if (this.abierta('concurso') && ['elige', 'cubo', 'cuadro', 'sala'].includes(this.concurso.fase)) this.cerrar('concurso');
    for (const id of ['casino', 'paneles', 'base', 'frente']) if (this.abierta(id)) this.cerrar(id); // (se quedaron allá)
    this.pintar('salvajes');
    this.pintar('mapa');
  }

  // ---- Pokémon de la zona (H): los del mapa donde estás (caminando por la hierba o la cueva, con SURF y bajo las rocas),
  // de los más comunes a los más raros, con su probabilidad y los niveles a los que te pueden salir (las mismas reglas
  // que el servidor, en reglas.js). Las marcas reflejan la Pokédex sin ocultar encuentros ni registrar descubrimientos.
  pintar_salvajes(c) {
    const mapa = this.contexto()?.mundo?.mapa;
    const enHistoria = this.historia()?.activa === true;
    const primero = this.equipo()?.[0];
    const guia = enHistoria || !entero(primero?.nivel, 1, 100) ? 0 : primero.nivel; // el servidor usa tu primer Pokémon
    const donde = [mapa?.hierbaSet?.size && 'en la hierba alta', mapa?.salvajes?.length && (mapa.hierbaSet?.size ? 'por el suelo' : 'al caminar')].filter(Boolean).join(' y ');
    const grupos = [
      { tabla: mapa?.encuentros, texto: `Salen ${donde || 'en la hierba alta'}`, cada: 'por paso' },
      { tabla: mapa?.encuentrosAgua, texto: 'Salen en el agua, con SURF', cada: 'por paso' },
      { tabla: mapa?.encuentrosRoca, texto: 'Salen al romper rocas con GOLPE ROCA', cada: 'por roca' },
    ].map((q) => ({ ...q, lista: resumenSalvajes(q.tabla, guia) })).filter((q) => q.lista.length);
    c.append(el('h3', 'titulo-seccion', texto(mapa?.nombre, 40) || 'Este lugar'));
    if (!grupos.length) {
      c.append(el('p', 'vacio', mapa?.hierbaSet?.size
        ? 'La hierba de aquí no tiene Pokémon salvajes.'
        : 'Aquí no salen Pokémon salvajes. Búscalos en la hierba alta, las cuevas y el mar.'));
      return;
    }
    const amuleto = this.pm?.amuletoQueda ?? 0;
    if (amuleto) c.append(el('p', 'ayuda amuleto-activo', `✦ Amuleto Iris activo: shiny ×3 (le quedan ${minutosAmuleto(amuleto)}).`));
    const d = this.datos;
    let sinVer = 0, total = 0;
    for (const q of grupos) {
      const por = Math.round(probEncuentro(q.tabla.tasa) * 1000) / 10;
      c.append(el('p', 'ayuda', `${q.texto}: ${String(por).replace('.', ',')} % ${q.cada}.`));
      if (!d) { c.append(el('p', 'cargando', 'Buscando en tu Pokédex...')); return; }
      const filas = el('div', 'lista-zona');
      filas.setAttribute('role', 'list');
      for (const s of q.lista) {
        const e = d.especies[s.especie];
        const formas = (e && d.porNum.get(e.num)) || [s.especie]; // otra forma de la misma especie también cuenta
        const atrapado = formas.some((i) => this.dex.atrapados.has(i));
        const visto = atrapado || formas.some((i) => this.dex.vistos.has(i));
        const nombre = this.nombreEspecie(s.especie);
        const f = el('div', `fila-zona${atrapado ? ' atrapado' : visto ? ' visto' : ' sin-ver'}`);
        f.setAttribute('role', 'listitem');
        const quien = el('span', 'quien');
        quien.append(el('span', 'nombre', nombre));
        if (e) quien.append(tiposDe(e.t));
        total++;
        if (!visto) sinVer++;
        const icono = iconoPk(s.especie);
        f.append(icono, quien, el('span', 'nv', s.min === s.max ? `Nv. ${s.min}` : `Nv. ${s.min}-${s.max}`), el('span', 'prob', `${s.prob} %`), el('span', 'marca'));
        f.title = `${nombre}: ${s.prob} % de los encuentros · ${atrapado ? 'Atrapado' : visto ? 'Visto' : 'Sin ver'}`;
        filas.append(f);
      }
      c.append(filas);
    }
    if (sinVer) c.append(el('p', 'ayuda', `${sinVer === total ? 'Ninguno te ha salido todavía' : sinVer === 1 ? 'Te falta ver 1' : `Te faltan ver ${sinVer}`}.`));
    if (guia > Math.min(...grupos.flatMap((q) => q.tabla.ranuras.map((r) => r[0])))) {
      c.append(el('p', 'ayuda', `Fuera de la historia, los de nivel más bajo salen cerca del de tu primer Pokémon (Nv. ${guia}).`));
    }
  }

  // ---- Pokédex
  pintar_pokedex(c) {
    const d = this.datos;
    if (!d) { c.append(el('p', 'cargando', 'Cargando la Pokédex...')); return; }
    const visto = (num) => d.porNum.get(num).some((i) => this.dex.vistos.has(i) || this.dex.atrapados.has(i));
    const atrapado = (num) => d.porNum.get(num).some((i) => this.dex.atrapados.has(i));
    const totalVistos = d.nums.filter(visto).length, totalAtrapados = d.nums.filter(atrapado).length;
    const resumen = el('div', 'cuenta-dex');
    for (const [t, v] of [['Vistos', totalVistos], ['Atrapados', totalAtrapados], ['Total', d.nums.length]]) {
      const x = el('span', null, `${t} `);
      x.append(el('b', null, String(v)));
      resumen.append(x);
    }
    const filtro = el('select');
    filtro.setAttribute('aria-label', 'Mostrar');
    for (const [v, t] of [['todos', 'Todos'], ['vistos', 'Vistos'], ['atrapados', 'Atrapados']]) { const o = el('option', null, t); o.value = v; filtro.append(o); }
    filtro.value = this.filtroDex || 'todos';
    const buscar = el('input');
    buscar.type = 'search'; buscar.placeholder = 'Buscar...'; buscar.maxLength = 24;
    buscar.setAttribute('aria-label', 'Buscar en la Pokédex');
    buscar.value = this.buscarDex || '';
    const lista = el('div', 'lista-dex');
    lista.setAttribute('role', 'list');
    const ficha = el('div', 'ficha-dex');
    const llenar = () => {
      this.filtroDex = filtro.value; this.buscarDex = buscar.value;
      const q = buscar.value.trim().toLocaleLowerCase('es');
      const filas = [];
      for (const num of d.nums) {
        const v = visto(num), a = atrapado(num);
        if ((filtro.value === 'vistos' && !v) || (filtro.value === 'atrapados' && !a)) continue;
        const i = d.porNum.get(num)[0];
        const nombre = v ? this.nombreEspecie(i) : '----------';
        if (q && !(v && nombre.toLocaleLowerCase('es').includes(q)) && !String(num).padStart(3, '0').includes(q)) continue;
        const f = boton('', () => {
          for (const x of lista.querySelectorAll('[aria-current]')) x.removeAttribute('aria-current');
          f.setAttribute('aria-current', 'true');
          this.pintarFicha(ficha, num);
        }, `fila-dex${a ? ' atrapado' : v ? ' visto' : ''}`);
        f.setAttribute('role', 'listitem');
        if (num === this.numDex) f.setAttribute('aria-current', 'true');
        f.append(el('span', 'num', String(num).padStart(3, '0')), v ? iconoPk(i) : el('span'), el('span', 'nombre', nombre), el('span', 'marca'));
        f.title = a ? 'Atrapado' : v ? 'Visto' : 'Sin ver';
        filas.push(f);
      }
      lista.replaceChildren(...(filas.length ? filas : [el('p', 'vacio', 'Nada por aquí todavía.')]));
    };
    filtro.addEventListener('change', llenar);
    buscar.addEventListener('input', llenar);
    const barraDex = el('div', 'barra-dex');
    barraDex.append(resumen, filtro, buscar);
    const cuerpo = el('div', 'dex');
    cuerpo.append(lista, ficha);
    c.append(barraDex, cuerpo);
    this.numDex = this.numDex && d.porNum.has(this.numDex) ? this.numDex : d.nums.find(visto) ?? d.nums[0];
    llenar();
    this.pintarFicha(ficha, this.numDex);
    lista.querySelector('[aria-current]')?.scrollIntoView({ block: 'center' });
  }

  pintarFicha(ficha, num) {
    const d = this.datos;
    this.numDex = num;
    const formas = d.porNum.get(num) || [];
    const vistoI = formas.find((i) => this.dex.atrapados.has(i)) ?? formas.find((i) => this.dex.vistos.has(i));
    const i = vistoI ?? formas[0];
    const e = d.especies[i];
    ficha.replaceChildren();
    // la pantalla de la Pokédex: su dibujo, su número, su nombre y sus tipos
    const pantalla = el('div', 'pantalla-dex'), quien = el('div', 'quien');
    const atrapado = formas.some((k) => this.dex.atrapados.has(k));
    quien.append(el('span', 'num', `N.º ${String(num).padStart(3, '0')}`), el('span', 'nombre', vistoI === undefined ? '???' : this.nombreEspecie(i)));
    if (vistoI !== undefined) quien.append(tiposDe(e.t), el('span', 'suave', atrapado ? 'Atrapado' : 'Visto'));
    pantalla.append(vistoI === undefined ? el('div', 'dibujo-dex') : dibujoPk(i, 'dibujo-dex'), quien);
    ficha.append(pantalla);
    if (vistoI === undefined) { ficha.append(el('p', 'vacio', 'Todavía no lo has visto. Búscalo en la hierba alta o pídele a un amigo que te lo enseñe.')); return; }
    this.pintarHabitat(ficha, formas);
    if (!atrapado) { ficha.append(el('p', 'vacio', 'Atrápalo para ver sus características, habilidades y evoluciones.')); return; }
    // características base
    const base = Array.isArray(e.b) ? e.b : [];
    const tabla = el('div', 'base-dex');
    base.slice(0, 6).forEach((v, k) => {
      tabla.append(el('span', 'rotulo', NOMBRE_CORTO[k]), el('span', 'valor', String(v)), barra(`barra${v >= 100 ? ' alta' : v < 60 ? ' baja' : ''}`, v / 180));
    });
    tabla.append(el('span', 'rotulo', 'Total'), el('span', 'valor', String(base.reduce((a, b) => a + b, 0))), el('span'));
    ficha.append(tabla);
    const datos = el('dl', 'datos-dex');
    const dato = (t, v) => { datos.append(el('dt', null, t), el('dd', null, v)); };
    const y = Array.isArray(e.y) ? e.y : [];
    dato('Da al vencerlo', y.map((v, k) => (v > 0 ? `${v} EV de ${NOMBRE_CORTO[k]}` : '')).filter(Boolean).join(', ') || '—');
    if (entero(e.x, 0, 65535)) dato('Experiencia base', String(e.x));
    if (entero(e.c, 0, 255)) dato('Ratio de captura', String(e.c));
    dato('Crecimiento', CURVAS[curvaValida(e.cr)]);
    if (entero(e.g, 0, 255)) dato('Sexo', e.g === 255 ? 'Sin sexo' : e.g === 0 ? 'Solo macho' : e.g === 254 ? 'Solo hembra' : `${Math.round((e.g / 256) * 100)} % hembra`);
    const habs = (Array.isArray(e.h) ? e.h : []).filter((h, k, l) => h > 0 && l.indexOf(h) === k).map((h) => texto(d.habilidades[h]?.n, 24)).filter(Boolean);
    if (habs.length) dato('Habilidades', habs.join(' / '));
    const de = d.previa.get(i);
    if (de !== undefined) dato('Evoluciona de', this.nombreEspecie(de));
    const llama = { pk: (x) => this.nombreEspecie(x), obj: (x) => texto(d.objetos[x]?.n, 24) || 'un objeto', mov: (x) => texto(d.movimientos?.[x]?.n, 24) || 'cierto movimiento' };
    const maneras = new Map(); // destino -> cómo (los que tienen varias maneras, una detrás de otra)
    for (const v of Array.isArray(e.ev) ? e.ev : []) {
      if (!Array.isArray(v) || !entero(v[1], 0, 65535) || !entero(v[2], 1, 4095) || !d.especies[v[2]] || !METODO_EVO[v[0]]) continue;
      maneras.set(v[2], [...(maneras.get(v[2]) ?? []), METODO_EVO[v[0]](v[1], llama)]);
    }
    const evos = [...maneras].map(([destino, como]) => `${this.nombreEspecie(destino)} (${como.join('; o ')})`);
    if (evos.length) dato('Evoluciona a', evos.join(', '));
    ficha.append(datos);
  }

  // Dónde vive: los lugares con hierba donde sale (o una de sus formas), por región, con su probabilidad y niveles;
  // donde estás ahora va marcado
  pintarHabitat(ficha, formas) {
    ficha.append(el('h3', 'titulo-seccion', 'Dónde vive'));
    if (!this.datos.habitat) { ficha.append(el('p', 'vacio', 'Sin datos de dónde vive (corre el extractor).')); return; }
    const lista = lugaresDe(this.datos.habitat, formas);
    if (!lista.length) {
      ficha.append(el('p', 'vacio', 'No sale en ningún lugar: se consigue de otra forma (evolucionando, de regalo o intercambiando).'));
      return;
    }
    const aqui = this.contexto()?.mundo?.mapa;
    const filas = el('div', 'habitat-dex');
    filas.setAttribute('role', 'list');
    for (const l of lista) {
      const f = el('div', `fila-habitat${aqui && aqui.nombre === l.nombre && (aqui.region ?? '') === l.region ? ' aqui' : ''}`);
      f.setAttribute('role', 'listitem');
      f.append(el('span', 'region', REGIONES_DEX[l.region] ?? '—'), el('span', 'lugar', l.nombre),
        el('span', 'nv', l.min === l.max ? `Nv. ${l.min}` : `Nv. ${l.min}-${l.max}`), el('span', 'prob', `${l.prob} %`));
      if (f.classList.contains('aqui')) f.title = 'Estás aquí';
      filas.append(f);
    }
    ficha.append(filas);
  }

  // El mapa sigue al personaje aunque la ventana permanezca abierta al viajar.
  pintar_mapa(c) {
    const { mapa } = this.contexto().mundo;
    const region = mapa.region || (mapa.lugar ? 'mayab' : null);
    const nombre = REGIONES_DEX[region] || mapa.nombre;
    const lienzo = el('canvas', 'region-rom');
    lienzo.width = ANCHO_GBA;
    lienzo.height = 160;
    lienzo.setAttribute('role', 'img');
    lienzo.setAttribute('aria-label', 'Mapa de ' + nombre + ' · ' + mapa.nombre);
    this.regionLista = null;
    c.append(lienzo);
    Object.assign(this, { lienzoRegion: lienzo, sobreRegion: null, cajaVuelo: el('div', 'vuelo'), vueloSobre: null });
    c.append(this.cajaVuelo);
    this.pintarVuelo();
    const sobre = (e) => {
      const r = lienzo.getBoundingClientRect();
      if (!r.width || !r.height) return;
      this.sobreRegion = [Math.floor((e.clientX - r.left) / r.width * 30), Math.floor((e.clientY - r.top) / r.height * 20)];
      this.pintarRegionLienzo();
    };
    lienzo.addEventListener('pointerdown', sobre);
    lienzo.addEventListener('mousemove', sobre);
    lienzo.addEventListener('mouseleave', () => { this.sobreRegion = null; this.pintarRegionLienzo(); });
    this.cargarRegion(region).then((r) => {
      if (this.lienzoRegion !== lienzo) return;
      this.regionLista = r;
      if (r || region !== 'mayab') { this.pintarRegionLienzo(); return; }
      const img = el('img', 'mapa-region'); // sin el mapa de la ROM: el dibujo de la página
      img.src = '/region/mayab.svg';
      img.alt = lienzo.getAttribute('aria-label');
      lienzo.replaceWith(img);
      this.lienzoRegion = null;
    });
  }

  // VUELO, debajo del mapa: un botón por pueblo que ya conoces (el servidor dice cuáles y si se puede ahora)
  pintarVuelo() {
    const v = this.vuelo, caja = this.cajaVuelo;
    if (!caja) return;
    caja.replaceChildren();
    if (!v) return;
    caja.append(el('h3', 'titulo-seccion', 'VUELO'));
    caja.append(el('p', 'nota', v.puede ? (v.lugares.length ? 'Elige a dónde volar:' : 'Aún no conoces ningún pueblo al que volar.') : v.motivo));
    if (!v.puede) return;
    const lista = el('div', 'lugares-vuelo');
    for (const l of v.lugares) {
      const b = boton(l.nombre, () => { this.enviar({ t: 'volar', lugar: l.lugar }); this.cerrar('mapa'); });
      const marcar = (cual) => { this.vueloSobre = cual; this.pintarRegionLienzo(); };
      for (const e of ['mouseenter', 'focus']) b.addEventListener(e, () => marcar(l));
      for (const e of ['mouseleave', 'blur']) b.addEventListener(e, () => marcar(null));
      lista.append(b);
    }
    caja.append(lista);
  }

  // Los pueblos a los que se puede volar, marcados en el mapa de la región (el que señalas en la lista, relleno)
  marcarVuelo(g, r) {
    if (!this.vuelo?.puede || !r.zonas) return;
    for (const l of this.vuelo.lugares) {
      const z = r.zonas[r.mapas[l.mapa]];
      if (!z) continue;
      const elegido = this.vueloSobre?.lugar === l.lugar;
      g.fillStyle = '#101018';
      g.fillRect(z.x * 8, z.y * 8, z.w * 8, z.h * 8);
      g.fillStyle = elegido ? '#f8f8f8' : '#48c8f8';
      g.fillRect(z.x * 8 + 1, z.y * 8 + 1, z.w * 8 - 2, z.h * 8 - 2);
    }
  }

  cargarRegion(region) {
    const imagen = (src) => new Promise((ok, mal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = mal; i.src = src; });
    if (region !== 'mayab') {
      if (!['kanto', 'johto', 'hoenn'].includes(region)) return Promise.resolve(null);
      this.atlas ??= fetch('/datos/interfaz/atlas.json').then(r => r.json()).catch(() => { this.atlas = null; return null; });
      this.fondos ??= new Map();
      if (!this.fondos.has(region)) {
        const carga = Promise.all([this.atlas, imagen('/datos/interfaz/atlas-' + region + '.png'), imagen('/datos/interfaz/region-cursor.png')])
          .then(([atlas, mapa, cursor]) => {
            const { zonas, mapas } = atlas[region];
            return { zonas, mapas, mapa, cursor, nombre: REGIONES_DEX[region] };
          }).catch(() => { this.fondos.delete(region); return null; });
        this.fondos.set(region, carga);
      }
      return this.fondos.get(region);
    }
    if (!this.region) {
      this.region = Promise.all([
        fetch('/datos/interfaz/region.json').then((r) => (r.ok ? r.json() : Promise.reject(new Error('sin región')))),
        imagen('/datos/interfaz/region.png'), imagen('/datos/interfaz/region-cursor.png'),
      ]).then(([info, mapa, cursor]) => {
        const celda = (v) => (Array.isArray(v) && entero(v[0], 0, 29) && entero(v[1], 0, 19) ? [v[0], v[1]] : null);
        const casillas = new Map();
        for (const [k, v] of Object.entries(info?.casillas ?? {}).slice(0, 200)) if (zona(k) && celda(v)) casillas.set(k, celda(v));
        const pueblos = (Array.isArray(info?.pueblos) ? info.pueblos : []).slice(0, 40)
          .map((p) => ({ n: texto(p?.n, 40), celdas: (Array.isArray(p?.celdas) ? p.celdas : []).slice(0, 4).map(celda).filter(Boolean) }))
          .filter((p) => p.n && p.celdas.length);
        return { casillas, pueblos, mapa, cursor, nombre: 'Mayab' };
      }).catch(() => null);
    }
    return this.region;
  }

  // Tu cabeza: la parte de arriba del cuadro de frente de tu personaje (16x14), con un borde oscuro (18x16).
  // Se guarda por hoja y fila: si cambias de ropa o de colores, sale otra.
  cabeza() {
    const r = this.dibujo?.retrato?.();
    if (!r?.img) return null;
    if (!this.cabezas) this.cabezas = new WeakMap();
    let porFila = this.cabezas.get(r.img);
    if (!porFila) { porFila = new Map(); this.cabezas.set(r.img, porFila); }
    if (porFila.has(r.sy)) return porFila.get(r.sy);
    const cuadro = document.createElement('canvas');
    cuadro.width = 16; cuadro.height = 32;
    const gc = cuadro.getContext('2d', { willReadFrequently: true });
    gc.drawImage(r.img, 0, r.sy, 16, 32, 0, 0, 16, 32);
    const px = gc.getImageData(0, 0, 16, 32).data;
    let arriba = 0;
    while (arriba < 31 && ![...Array(16).keys()].some((x) => px[(arriba * 16 + x) * 4 + 3])) arriba++;
    const sola = document.createElement('canvas');
    sola.width = 16; sola.height = 14;
    sola.getContext('2d').drawImage(cuadro, 0, arriba, 16, 14, 0, 0, 16, 14);
    const sombra = document.createElement('canvas');
    sombra.width = 16; sombra.height = 14;
    const gs = sombra.getContext('2d');
    gs.drawImage(sola, 0, 0);
    gs.globalCompositeOperation = 'source-in';
    gs.fillStyle = '#101018';
    gs.fillRect(0, 0, 16, 14);
    const cab = document.createElement('canvas');
    cab.width = 18; cab.height = 16;
    const g = cab.getContext('2d');
    for (const [dx, dy] of [[0, 1], [2, 1], [1, 0], [1, 2]]) g.drawImage(sombra, dx, dy);
    g.drawImage(sola, 1, 1);
    porFila.set(r.sy, cab);
    return cab;
  }

  pintarRegionLienzo() {
    const lienzo = this.lienzoRegion, r = this.regionLista;
    if (!lienzo?.isConnected || !this.abierta('mapa')) return;
    const g = lienzo.getContext('2d');
    g.imageSmoothingEnabled = false;
    const { mundo, yo } = this.contexto(), m = mundo.mapa, s = this.sobreRegion;
    const fr = (pos, total) => Math.max(0, Math.min(0.999, ((pos ?? 0) + 0.5) / total));
    const fx = fr(yo?.x, m.ancho), fy = fr(yo?.y, m.alto);
    let t = texto(m.nombre, 40), donde;
    if (r) {
      g.drawImage(r.mapa, 0, 0);
      this.marcarVuelo(g, r);
      if (s && Math.floor(performance.now() / 500) % 2 === 0) g.drawImage(r.cursor, s[0] * 8 - 4, s[1] * 8 - 4);
      const z = r.zonas?.[r.mapas[m.id]];
      const celda = z ? [z.x + Math.floor(fx * z.w), z.y + Math.floor(fy * z.h)] : r.casillas?.get(zona(m.lugar));
      if (celda) donde = celda.map(n => n * 8 + 4);
      if (s) {
        const p = r.zonas ? Object.values(r.zonas).find(q => s[0] >= q.x && s[0] < q.x + q.w && s[1] >= q.y && s[1] < q.y + q.h)
          : r.pueblos.find(q => q.celdas.some(([x, y]) => x === s[0] && y === s[1]));
        if (p) t = p.n;
      }
      if (this.vueloSobre) t = 'Volar a ' + this.vueloSobre.nombre;
      t = r.nombre + ' · ' + t;
    } else {
      // Isla Coliseo y paquetes sin atlas. Usar las dos capas del escenario actual.
      const escala = Math.min(236 / m.ancho, 132 / m.alto);
      const w = Math.round(m.ancho * escala), h = Math.round(m.alto * escala);
      const x = Math.floor((240 - w) / 2), y = Math.floor((136 - h) / 2), margen = m.margen * 16;
      g.fillStyle = '#193553'; g.fillRect(0, 0, 240, 160);
      for (const img of [mundo.abajo, mundo.arriba]) g.drawImage(img, margen, margen, m.ancho * 16, m.alto * 16, x, y, w, h);
      donde = [Math.round(x + fx * w), Math.round(y + fy * h)];
    }
    const cab = donde && this.cabeza();
    if (cab) g.drawImage(cab, donde[0] - 9, donde[1] - 11);
    const f = this.dibujo?.fuente, marcos = this.dibujo?.marcos;
    if (f?.listo && marcos?.listo) {
      let corto = t;
      while (f.ancho(corto) > 220 && corto.length > 4) corto = `${corto.slice(0, -2)}…`;
      const w = Math.min(ANCHO_GBA, f.ancho(corto) + 18);
      marcos.dibujar(g, this.acciones.marco(), 0, 136, w, 24);
      f.escribir(g, corto, 9, 140, { colores: TINTA_ROM });
    }
    lienzo.title = t;
  }

  // ---- Casino (publico/casino.js) y Guardería (publico/crianza.js)
  pintar_casino(c) { this.casino.pintar(c); }
  pintar_concurso(c) { this.concurso.pintar(c); } // (publico/concurso.js)
  pintar_paneles(c) { this.piezas.pintar(c); } // (publico/paneles.js)
  pintar_base(c) { this.base.pintar(c); } // (publico/base.js)
  pintar_frente(c) { this.frente.pintar(c); } // (publico/frente.js)
  pintar_guarderia(c) { this.guarderia.pintar(c); }

  // ---- Cambiar personaje (I): de vuelta al menú del principio, preguntando antes
  pintar_salir(c) {
    c.append(el('p', null, 'Vuelves al menú del principio para cambiar de personaje o de cuenta. Tu partida se guarda donde estás.'));
    const pie = el('div', 'pie');
    pie.append(boton('Salir al menú', () => { this.cerrar('salir'); this.acciones.salirAlInicio?.(); }, 'boton primario'), boton('Seguir jugando', () => this.cerrar('salir')));
    c.append(pie);
  }

  // ---- Coliseo (J): publico/coliseo.js. Se repinta seguido (la llave en vivo): se queda donde estabas mirando
  pintar_coliseo(c) {
    this.paneles.get('coliseo').classList.add('centro');
    this.coliseo.pintar(c);
  }

  repintarColiseo() {
    if (!this.abierta('coliseo')) return;
    const panel = this.paneles.get('coliseo');
    const x = panel.querySelector('.llave')?.scrollLeft ?? 0;
    this.pintar('coliseo');
    const llave = panel.querySelector('.llave');
    if (llave) llave.scrollLeft = x;
  }

  // ---- Comercio
  // ---- Comercio (C): el tablón de ofertas (publico/mercado.js); un intercambio directo con un amigo (desde Amigos)
  // se hace en esta misma ventana mientras está abierto
  pintar_comercio(c) {
    if (this.notaComercio) c.append(el('p', 'nota-comercio', this.notaComercio));
    if (this.trato) { this.paneles.get('comercio').classList.remove('centro'); this.pintarTrato(c); return; }
    this.paneles.get('comercio').classList.add('centro');
    this.notaComercio = '';
    this.mercado.pintar(c);
  }

  descripcionSet(s) {
    if (!s || typeof s !== 'object') return ['—'];
    const lineas = [`${this.nombreEspecie(s.especie)} · Nv. ${entero(s.nivel, 1, 100) ? s.nivel : '?'}`];
    if (entero(s.naturaleza, 0, 24)) lineas.push(describirNaturaleza(s.naturaleza));
    const movs = (Array.isArray(s.movimientos) ? s.movimientos : []).filter((m) => entero(m, 1, 4095));
    if (movs.length) lineas.push(`${movs.length} movimiento(s)`);
    if (entero(s.objeto, 1, 4095)) lineas.push(`Lleva ${texto(this.datos?.objetos[s.objeto]?.n, 24) || 'un objeto'}`);
    return lineas;
  }

  pintarTrato(c) {
    const t = this.trato, yoLado = t.lado, otroLado = 1 - t.lado;
    c.append(el('h3', 'titulo-seccion', `Intercambio con ${t.con.nombre}`));
    const mesa = el('div', 'mesa-trato'), especies = this.datos?.especies ?? [];
    const mio = el('div', 'lado-trato'), ofertaMia = t.ofertas[yoLado];
    mio.append(el('h4', null, t.ok[yoLado] ? 'Tú ofreces (confirmado)' : 'Tú ofreces'));
    const equipo = this.equipo() || [], caja = this.caja() || [];
    const selector = el('div', 'fila-elegir'), lista = el('div', 'lista-trato');
    const elegir = (de) => {
      lista.replaceChildren();
      for (const b of selector.children) b.disabled = b.value === de;
      (de === 'caja' ? caja : equipo).forEach((s, i) => {
        const elegida = ofertaMia?.de === de && ofertaMia.i === i;
        lista.append(ranura(s, especies[s.especie], { elegida, alClic: () => this.enviar({ t: 'trato_ofrecer', de, i }) }));
      });
      requestAnimationFrame(() => {
        lista.scrollTop = lista.querySelector('.elegida')?.offsetTop ?? 0;
      });
    };
    if (caja.length) {
      for (const [de, nombre] of [['equipo', 'Equipo'], ['caja', `PC (${caja.length})`]]) {
        const b = boton(nombre, () => elegir(de), 'boton chico');
        b.value = de;
        selector.append(b);
      }
      mio.append(selector);
    }
    mio.append(lista);
    elegir(ofertaMia?.de ?? 'equipo');
    if (ofertaMia?.set) {
      const p = ofertaMia.set;
      mio.append(el('span', 'nota', `${ofertaMia.de === 'caja' ? 'PC' : 'Equipo'} · ${especies[p.especie]?.n ?? 'Pokémon'} Nv. ${p.nivel}`), botonFicha(p, () => this.datos));
    }
    const suyo = el('div', 'lado-trato');
    suyo.append(el('h4', null, t.ok[otroLado] ? `${t.con.nombre} ofrece (confirmado)` : `${t.con.nombre} ofrece`));
    const oferta = t.ofertas[otroLado], carta = el('div', 'oferta');
    const s = oferta?.set;
    if (s && entero(s.especie, 1, 4095) && entero(s.nivel, 1, 100)) {
      const r = ranura(s, especies[s.especie], { elegida: true });
      r.disabled = true;
      carta.append(r, botonFicha(s, () => this.datos));
      for (const l of this.descripcionSet(s).slice(1)) carta.append(el('span', null, l));
    } else carta.append(el('span', null, 'Todavía no elige.'));
    suyo.append(carta);
    mesa.append(mio, suyo);
    const listos = t.ofertas[0] && t.ofertas[1];
    const confirmar = boton(t.ok[yoLado] ? 'Esperando al otro...' : 'Confirmar intercambio', () => this.enviar({ t: 'trato_confirmar' }));
    confirmar.disabled = !listos || t.ok[yoLado];
    const cancelar = boton('Cancelar', () => this.enviar({ t: 'trato_cancelar' }), 'secundario');
    const pie = el('div', 'pie');
    pie.append(confirmar, cancelar);
    c.append(mesa, el('p', 'nota', 'Si cambias tu oferta, los dos tienen que volver a confirmar. Algunos Pokémon evolucionan al intercambiarlos.'), pie);
  }

  // ---- Amigos
  pintar_amigos(c) {
    const a = this.amigos;
    if (!a) { c.append(el('p', 'cargando', 'Cargando tus amigos...')); return; }
    if (a.invitado) { c.append(el('p', 'vacio', 'Los invitados no tienen lista de amigos. Crea una cuenta (en la pantalla de inicio) para guardar amigos, tu Pokédex y tu personaje.')); return; }
    const perfil = nombre => boton('Perfil', () => this.enviar({ t: 'perfil', nombre }), 'boton chico');
    c.append(boton('Mi perfil', () => this.enviar({ t: 'perfil', yo: true })));
    const forma = el('form', 'agregar-amigo');
    const nombre = el('input');
    nombre.maxLength = 16; nombre.placeholder = 'Nombre de su cuenta'; nombre.autocomplete = 'off';
    nombre.setAttribute('aria-label', 'Nombre de la cuenta de tu amigo');
    forma.append(nombre, boton('Pedir amistad', () => forma.requestSubmit()));
    forma.addEventListener('submit', (e) => {
      e.preventDefault();
      const n = limpiarNombre(nombre.value);
      if (!n) { this.nota('Escribe un nombre válido.', true); return; }
      this.enviar({ t: 'amigo_pedir', nombre: n });
      nombre.value = '';
    });
    c.append(forma);
    if (a.solicitudes.length) {
      c.append(el('h3', 'titulo-seccion', 'Te piden amistad'));
      const ul = el('ul', 'lista-gente');
      for (const n of a.solicitudes) {
        const li = el('li');
        li.append(el('span', 'luz'), el('b', 'quien', n),
          boton('Aceptar', () => this.enviar({ t: 'amigo_responder', nombre: n, si: true })),
          boton('Rechazar', () => this.enviar({ t: 'amigo_responder', nombre: n, si: false }), 'secundario'));
        ul.append(li);
      }
      c.append(ul);
    }
    c.append(el('h3', 'titulo-seccion', `Tus amigos (${a.amigos.length})`));
    const ul = el('ul', 'lista-gente');
    const orden = [...a.amigos].sort((x, y) => Number(y.conectado) - Number(x.conectado) || x.nombre.localeCompare(y.nombre, 'es'));
    for (const f of orden) {
      const li = el('li', f.conectado ? 'conectado' : 'desconectado');
      const info = el('span', 'quien');
      info.append(el('b', null, f.nombre), el('small', null, f.conectado ? `Conectado${f.lugar ? ` · ${f.lugar}` : ''}` : 'Desconectado'));
      const comerciar = boton('Intercambiar', () => { this.enviar({ t: 'trato_pedir', id: f.id }); this.nota(`Esperando a ${f.nombre}...`); });
      comerciar.disabled = !f.conectado || !f.id;
      const quitar = boton('Quitar', () => {
        if (this.quitando !== f.nombre) { this.quitando = f.nombre; this.nota(`Pulsa «Quitar» otra vez para quitar a ${f.nombre}.`); return; }
        this.quitando = null;
        this.enviar({ t: 'amigo_quitar', nombre: f.nombre });
      }, 'secundario');
      li.classList.add('amigo-perfil');
      li.append(el('span', 'luz'), info, perfil(f.nombre), comerciar, quitar);
      ul.append(li);
    }
    if (!a.amigos.length) ul.append(el('li', 'vacio', 'Aún no tienes amigos agregados. Pide amistad con el nombre de su cuenta.'));
    c.append(ul);
    if (a.enviadas.length) c.append(el('p', 'nota', `Esperando respuesta de: ${a.enviadas.join(', ')}`));
    if (a.otros?.length) {
      c.append(el('h3', 'titulo-seccion', 'Otros jugadores en línea'));
      const lista = el('ul', 'lista-gente');
      for (const n of a.otros) {
        const li = el('li', 'conectado');
        li.append(el('span', 'luz'), el('b', 'quien', n), perfil(n));
        lista.append(li);
      }
      c.append(lista);
    }
    c.append(boton('Actualizar', () => this.enviar({ t: 'amigos' }), 'secundario'));
  }
}
