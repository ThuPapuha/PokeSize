import { botonPlegar } from './ventanas.js';
// Ventana de combate con las gráficas del juego: el fondo de terreno, la caja de texto con sus menús,
// las cajas de PS, los botones de megaevolución/Z/Dinamax/Tera y las letras salen de la ROM
// (datos/combate/interfaz). Se dibuja a 240x160 como el GBA y se agranda sin suavizar.
// El servidor decide todo y manda los eventos con el texto ya escrito; aquí solo se reproducen
// uno tras otro, con las animaciones de los movimientos y sus sonidos. El terreno, los Pokémon y las
// animaciones los dibuja el código del juego traducido (escenaCombate.js); si faltan sus datos se usa
// la versión aproximada de animacion.js.
import { TIPOS } from './reglas.js';
import { Fuente, cargarImagen } from './texto.js';
import { Animador } from './animacion.js';
import { cargarMotorGba, centroDoble, EscenaCombate } from './escenaCombate.js';
import { lineaMov } from './movimientos.js';
import { LANZAR, cuadroAnim, duracionAnim, xEntrando, xLanzando, xRivalEntrando, xRivalSaliendo, fotoDe, tieneFoto, vueloBola } from './lanzamiento.js';

const ANCHO = 240, ALTO = 160;
const CUADRO = 1000 / 60;
const RUTA = '/datos/combate/interfaz';
export const COLOR_TIPO = ['#a8a878', '#c03028', '#a890f0', '#a040a0', '#e0c068', '#b8a038', '#a8b820', '#705898', '#b8b8d0', '#68a090',
  '#f08030', '#6890f0', '#78c850', '#f8d030', '#f85888', '#98d8d8', '#7038f8', '#705848', '#ee99ac'];

// Cajas de PS: posición en pantalla, dónde está su dibujo en ps.png y dónde van el nombre y el nivel
const CAJA = [
  { x: 12, y: 14, fy: 64, h: 32, nombre: 8, nivel: 64, barra: 23, estado: 8 }, // rival (arriba)
  { x: 126, y: 72, fy: 0, h: 64, nombre: 16, nivel: 72, barra: 31, estado: 16 }, // tuyo (abajo)
];
const MON = [{ x: 176, y: 40 }, { x: 72, y: 80 }]; // centro de cada Pokémon
// Columnas de izquierda a derecha: rival 0, propio 0, rival 1, propio 1.
const ALTURA_DOBLE = [32, 80, 40, 84];
const CAJA_DOBLE = [
  { ...CAJA[0], x: 4, y: -2 }, { ...CAJA[1], x: 124, y: 59 },
  { ...CAJA[0], x: 12, y: 21 }, { ...CAJA[1], x: 132, y: 84 },
];
const esPropio = (pant) => (pant & 1) === 1;
const BOLA_TIRO = 1; // el icono de la POKé BALL (la que vuela al sacar un Pokémon: lanzamiento.js)
const TERRENO = { salvaje: 0, jugadores: 8 }; // hierba alta / edificio (como los combates por cable)
// Clase de combate -> la fanfarria al ganar (las dos son nombres de indice.audio.combate)
const ESTILOS = {
  salvaje: 'victoria', legendario: 'victoria', entrenador: 'victoriaEntrenador', rival: 'victoriaEntrenador',
  malo: 'victoriaMalo', jefe: 'victoriaMalo', gimnasio: 'victoriaGimnasio', altoMando: 'victoriaLiga', campeon: 'victoriaLiga',
};
const BAJO_TECHO = new Set(['gimnasio', 'altoMando', 'campeon', 'jefe']); // se pelean dentro de un edificio
const ICONO_ESTADO = { ven: 0, tox: 0, par: 1, dor: 2, con: 3, que: 4 };
// Animaciones del juego que no son de movimientos (B_ANIM_*; los números de Quetzal son los de 1.13.2)
const ANIM = { ETAPAS: 0, DRENADORAS: 13, MEGA: 22, CAMBIO_FORMA: 24, PRIMIGENIA: 30, PODER_Z: 34, ULTRA: 37, DINAMAX: 39, TERA_CARGA: 50, TERA: 51 };
// efectos de fin de turno y objetos sobre el mismo Pokémon (HELD_ITEM_EFFECT, HANGED_ON, INGRAIN_HEAL, AQUA_RING_HEAL, SALT_CURE_DAMAGE)
const ANIM_RESIDUAL = { objeto: 6, aguanta: 8, raiz: 20, anillo: 31, salazon: 38 };
const ANIM_ESPECIAL = { VUELVE_JUGADOR: 1, VUELVE_RIVAL: 2 }; // B_ANIM_SWITCH_OUT_*_MON
const ANIM_ESTADO = { ven: 0, tox: 0, confuso: 1, que: 2, dor: 4, par: 5, con: 6, maldito: 7 }; // B_ANIM_STATUS_*
const ANIM_CLIMA = { lluvia: 9, sol: 10, arena: 11, granizo: 12, nieve: 36 };
const ANIM_FORMA = { mega: [ANIM.MEGA], primal: [ANIM.PRIMIGENIA], ultra: [ANIM.ULTRA], tera: [ANIM.TERA_CARGA, ANIM.TERA], dinamax: [ANIM.DINAMAX], gigamax: [ANIM.CAMBIO_FORMA, ANIM.DINAMAX] };
// Cambio de características: STAT_ANIM_PLUS1/MINUS1/PLUS2/MINUS2 + el número de la característica (STAT_ATK = 1...),
// o una sola animación si suben (o bajan) varias a la vez, como Danza Dragón
const STAT_GBA = { at: 1, df: 2, ve: 3, ae: 4, de: 5, pr: 6, ev: 7 };
const STAT_ANIM = { sube: 13, baja: 20, subeMucho: 35, bajaMucho: 42 };
// SE_M_STAT_INCREASE/DECREASE; al atrapar: SE_BALL_THROW, SE_BALL_OPEN, SE_BALL_TRADE, SE_BALL_BOUNCE_1-4, SE_BALL (cada
// sacudida), SE_RG_BALL_CLICK y la fanfarria MUS_RG_CAUGHT_INTRO
const SE_DEL_CODIGO = [239, 245, 61, 15, 60, 56, 57, 58, 59, 23, 254, 531, 102];
// El brillo de un POKéMON shiny al salir, como TryShinyAnimation del juego (battle_anim_throw.c de la expansión): tras
// 60 cuadros salen dos tandas de 5 estrellas doradas (ANIM_TAG_GOLD_STARS: una grande, tres medianas y una chica), una
// cada 4 cuadros. Las de una tanda giran a su alrededor (radio 24, 12/256 de vuelta por cuadro, 21 cuadros) y las de
// la otra lo cruzan en diagonal desde abajo a la izquierda (5 px por cuadro, aparecen 4 cuadros después). Con la
// primera diagonal suena SE_SHINY, a la izquierda si es tuyo y a la derecha si es del rival. La pelea espera.
const SE_SHINY = 102;
const ESTRELLAS = '/datos/combate/anim/gfx/10233_10233.png'; // 16 tiles de 8x8 en fila (0-3 la grande, 4 mediana, 5 chica)
const BRILLO = { espera: 60, cada: 4, n: 5, gira: 21, cruza: 16 };
const FIN_BRILLO = BRILLO.espera + BRILLO.cada * (BRILLO.n - 1) + Math.max(BRILLO.gira, BRILLO.cruza);
// Dónde va cada estrella del brillo en el cuadro k (relativo al centro del Pokémon): [{ x, y, t: 0 grande / 1 / 2 }]
export function estrellasBrillo(k) {
  const r = [];
  for (let i = 0; i < BRILLO.n; i++) {
    const a = k - (BRILLO.espera + i * BRILLO.cada), t = i === 0 ? 0 : i < 4 ? 1 : 2;
    if (a >= 0 && a < BRILLO.gira) { const ang = ((12 * a) / 256) * Math.PI * 2; r.push({ x: Math.trunc(Math.sin(ang) * 24), y: Math.trunc(Math.cos(ang) * 24), t }); }
    if (a >= 4 && a < BRILLO.cruza) r.push({ x: -32 + 5 * (a - 3), y: 32 - 5 * (a - 3), t });
  }
  return r;
}
// Al atrapar a uno, como en el juego: la fanfarria (la toca el código de la Poké Ball) y luego MUS_CAUGHT
// ("¡Ya está!...{WAIT_SE}{PLAY_BGM MUS_CAUGHT}")
const FANFARRIA_ATRAPADO = 531, MUS_ATRAPADO = 352;
// La Poké Ball que se lanza: los objetos 1-27 de Quetzal son las del enum PokeBall de la animación (Poké, Super,
// Ultra, Master, Honor, Curación, Malla, Nido, Buceo, Ocaso, Turno, Veloz...); otra cosa, la Poké Ball
// la ball de la animación: el objeto es su número de PokeBall (1 Poké ... 26 Ente); la Gloria Ball (27) no
// termina en el código de Quetzal (y no se consigue), así que esa y cualquier otra cosa van como Poké Ball
const idBall = (objeto) => (entero(objeto, 1, 26) ? objeto : 1);
const AYUDA = 'WASD o flechas: mover · Z/Enter: aceptar · X/Esc: volver · E: megaevolución/Z/Dinamax/Tera';
// Los datos de los movimientos (con su descripción de la ROM), para la ayuda al elegir uno: por número y por nombre
// (el servidor manda el nombre; el número, desde que lo agrega)
let infoMovs = null;
function cargarInfoMovs() {
  infoMovs ??= fetch('/datos/combate/movimientos.json').then((r) => (r.ok ? r.json() : [])).catch(() => []).then((l) => {
    const lista = Array.isArray(l) ? l : [];
    const porNombre = new Map();
    for (const m of lista) if (m && typeof m.n === 'string' && !porNombre.has(m.n)) porNombre.set(m.n, m);
    return { lista, porNombre };
  });
  return infoMovs;
}
const STAT_ANIM_VARIAS = { sube: 55, subeMucho: 56, baja: 57, bajaMucho: 58 };
const TIRA = { mensaje: 0, accion: 160, movs: 320 }; // franjas de caja.png (se ven sus filas 112-159)
const TRUCOS = ['mega', 'z', 'dinamax', 'tera'];
const MOVER_MENU = { KeyA: [-1, 0], KeyD: [1, 0], KeyW: [0, -1], KeyS: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const NV = ''; // la letra "Nv" de la fuente pequeña
const BLANCO = [[255, 255, 255], [107, 90, 115]];
const GRIS = [[173, 173, 181], [231, 231, 231]];
const MANTENER = 50; // cuadros que queda un mensaje antes de pasar al siguiente
const POS_ACCION = [[136, 121], [192, 121], [136, 137], [192, 137]];
const POS_MOV = [[16, 121], [88, 121], [16, 137], [88, 137]];
const POS_EQUIPO = [0, 1, 2, 3, 4, 5].map((i) => [2 + (i % 2) * 120, 2 + Math.floor(i / 2) * 37]);
const BOTON_TRUCO = { x: 106, y: 70, tam: 32 }, BOTON_DOBLE = { x: 96, y: 46, tam: 24 };
// Iconos de objetos de la ROM (datos/interfaz/objetos.png: 32 por fila, 24x24, el índice es el número del objeto)
export const ICONOS = { ruta: '/datos/interfaz/objetos.png', porFila: 32, tam: 24 };
const FILAS_MOCHILA = 7; // filas de la lista de la mochila que caben arriba de la caja de texto

const entero = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
const texto = (v, max = 200) => (typeof v === 'string' ? v.slice(0, max) : '');
const limitar = (v, a, b) => Math.max(a, Math.min(b, v));
// Valor de una tabla por una clave que manda el servidor (sin caer en las del prototipo, como "constructor")
const de = (tabla, k) => (typeof k === 'string' && Object.hasOwn(tabla, k) ? tabla[k] : undefined);

function fraccionXp(p) {
  if (!Number.isFinite(p.xp)) return 0;
  if (!p.siguienteXp) return 1;
  return limitar((p.xp - p.inicioXp) / Math.max(1, p.siguienteXp - p.inicioXp), 0, 1);
}

function pintarXp(g, x, y, fraccion) {
  // En la caja de PS del jugador, ocho baldosas de 8 px, color 11 de la paleta.
  g.fillStyle = '#42ceff';
  g.fillRect(x, y, fraccion > 0 ? Math.max(1, Math.floor(64 * fraccion)) : 0, 2);
}

// Pokémon visible (lo que manda el servidor en "entra"/"forma"/estado), ya limpio
function pokemonDe(p) {
  if (!p || typeof p !== 'object') return null;
  if (!entero(p.sp, 1, 4095) || !entero(p.ps, 0, 99999) || !entero(p.max, 1, 99999)) return null;
  return {
    n: texto(p.n, 24) || '???', sp: p.sp, nv: entero(p.nv, 1, 120) ? p.nv : 1, ps: p.ps, max: p.max,
    genero: ['♀','♂'].includes(p.genero) ? p.genero : '', xp:p.xp, inicioXp:p.inicioXp, siguienteXp:p.siguienteXp,
    est: de(ICONO_ESTADO, p.est) !== undefined ? p.est : null,
    tipos: Array.isArray(p.tipos) ? p.tipos.filter((t) => entero(t, 0, 18)).slice(0, 3) : [],
    tera: entero(p.tera, 0, 18) ? p.tera : null, dmax: p.dmax === true, gmax: p.gmax === true, mega: p.mega === true,
    shiny: p.shiny === true,
  };
}

// espaldas.json: { ids, cuadros, anims: [{ quieto, lanzar: [[cuadro, duración], ...] }] } (herramientas/espaldas.mjs)
function espaldasValidas(info) {
  if (!info || !Array.isArray(info.ids) || !Array.isArray(info.anims) || !Array.isArray(info.cuadros)) return false;
  return info.ids.every((_, i) => {
    const a = info.anims[i], n = info.cuadros[i];
    return entero(n, 1, 8) && a && entero(a.quieto, 0, n - 1) && Array.isArray(a.lanzar) && a.lanzar.length > 0
      && a.lanzar.every((p) => Array.isArray(p) && entero(p[0], 0, n - 1) && entero(p[1], 0, 63));
  });
}

// Sprites de los Pokémon (frente a la izquierda, espalda a la derecha, 64x64 cada uno; los shiny, de
// datos/pokemon-shiny). Se calcula cuánto bajarlos para que "pisen" el suelo, como el desfase de cada especie en el juego.
const sprites = new Map();
function spriteDe(sp, shiny = false) {
  const clave = shiny ? `${sp}s` : sp;
  let s = sprites.get(clave);
  if (!s) {
    s = { img: new Image(), listo: false, marcos: [null, null], des: [0, 0] };
    s.img.onload = () => {
      for (const lado of [0, 1]) {
        const c = document.createElement('canvas');
        c.width = 64; c.height = 64;
        const g = c.getContext('2d', { willReadFrequently: true });
        g.drawImage(s.img, lado ? 64 : 0, 0, 64, 64, 0, 0, 64, 64);
        const d = g.getImageData(0, 0, 64, 64).data;
        let abajo = 63;
        while (abajo > 0 && ![...Array(64).keys()].some((x) => d[(abajo * 64 + x) * 4 + 3] > 0)) abajo--;
        s.marcos[lado] = c;
        s.des[lado] = limitar(63 - abajo, 0, 40);
      }
      s.listo = true;
    };
    s.img.src = `/datos/pokemon${shiny ? '-shiny' : ''}/${sp}.png`;
    sprites.set(clave, s);
  }
  return s;
}

export class VentanaCombate {
  // espalda(): tu personaje (su id); sale de espaldas a lanzar tu Poké Ball si tiene dibujo grande en espaldas.json
  //   (el chico, la chica, Potter); los demás usan el del chico
  // graficoNpc(s): el graphicsId de la ROM del sprite s de un NPC (para el dibujo de frente de quien te reta)
  // personajeDe(nombre): el personaje del jugador con ese nombre (para verlo de frente si te reta otro jugador)
  // especieDe(id): si ese personaje es un POKéMON, su especie (entra él, con su dibujo de combate); si no, 0
  constructor({ raiz, enviar, sonido, alCerrar, espalda = null, graficoNpc = null, personajeDe = null, especieDe = null }) {
    this.raiz = raiz;
    this.espalda = espalda;
    this.graficoNpc = graficoNpc;
    this.personajeDe = personajeDe;
    this.especieDe = (id) => (typeof id === 'string' && especieDe?.(id)) || 0;
    this.enviar = enviar;
    this.sonido = sonido;
    this.alCerrar = alCerrar;
    this.pelea = 0;
    this.fuente = new Fuente();
    this.anim = new Animador({ sonido, posicion: (p) => this.centroMon(p) });
    this.gba = null; // la escena con el motor del juego, cuando termina de cargar
    this.usaGba = false;
    cargarMotorGba()
      .then((m) => {
        this.gba = new EscenaCombate(m, sonido, {
          idBall,
          // al atraparlo el juego para la música (m4aMPlayAllStop) y toca la fanfarria; al acabar, la de atrapado
          pararMusica: () => sonido.parar(),
          se: (id, pan) => {
            if (id !== FANFARRIA_ATRAPADO) { sonido.se(id, pan); return; }
            const pelea = this.pelea;
            sonido.fanfarria(id, () => { if (this.abierta && this.pelea === pelea) sonido.musica(MUS_ATRAPADO); });
          },
        });
      })
      .catch((e) => console.info('Animaciones del juego no disponibles; se usan las aproximadas:', e.message));
    this.listo = false;
    this.construir();
  }

  get abierta() { return !this.raiz.hidden; }

  construir() {
    const r = this.raiz;
    r.replaceChildren();
    const el = (tag, clase, contenido) => {
      const e = document.createElement(tag);
      if (clase) e.className = clase;
      if (contenido !== undefined) e.textContent = contenido;
      return e;
    };
    this.titulo = el('h2', 'titulo');
    this.botonSalir = el('button', 'salir', 'Dejar de mirar (Esc)');
    this.botonSalir.type = 'button';
    this.botonSalir.addEventListener('click', () => {
      this.salir();
    });
    const cabeza = el('div', 'cabeza');
    this.plegar = botonPlegar('Pelea');
    cabeza.append(this.titulo, this.plegar, this.botonSalir);
    this.lienzo = el('canvas', 'pantalla-combate');
    this.lienzo.width = ANCHO;
    this.lienzo.height = ALTO;
    this.lienzo.addEventListener('click', (e) => this.clic(e));
    this.g = this.lienzo.getContext('2d');
    this.registro = el('p', 'solo-lector'); // lo que dice la caja de texto, para lectores de pantalla
    this.registro.setAttribute('role', 'log');
    this.registro.setAttribute('aria-live', 'polite');
    this.ayuda = el('p', 'ayuda-combate', AYUDA);
    this.textoAyuda = AYUDA;
    cargarInfoMovs().then((x) => { this.infoMovs = x; });
    r.append(cabeza, this.lienzo, this.ayuda, this.registro);
  }

  cargarRecursos() {
    if (!this.cargando) {
      this.cargando = Promise.all([
        this.fuente.cargar(RUTA),
        ...['fondos', 'caja', 'ps', 'botones'].map((n) => cargarImagen(`${RUTA}/${n}.png`)),
      ]).then(([info, fondos, caja, ps, botones]) => {
        this.img = { fondos, caja, ps, botones };
        const c = info.colores || {};
        const color = (v, d) => (Array.isArray(v) && v.length === 2 && v.every((x) => Array.isArray(x) && x.length === 3) ? v : d);
        this.colores = { mensaje: color(c.mensaje, BLANCO), menu: color(c.menu, [[41, 49, 49], [181, 189, 181]]) };
        this.listo = true;
      }).catch((e) => { this.cargando = null; console.warn('Interfaz de combate:', e.message); });
      cargarImagen(ICONOS.ruta).then((i) => { this.iconos = i; }).catch(() => { this.iconos = null; });
      cargarImagen(ESTRELLAS).then((i) => { this.estrellas = i; }).catch(() => { this.estrellas = null; }); // el brillo shiny
      // el chico y la chica de espaldas con su animación de lanzar (herramientas/espaldas.mjs)
      Promise.all([fetch(`${RUTA}/espaldas.json`).then((r) => (r.ok ? r.json() : null)), cargarImagen(`${RUTA}/espaldas.png`)])
        .then(([info, img]) => { this.espaldas = espaldasValidas(info) ? { info, img } : null; })
        .catch(() => { this.espaldas = null; });
      // los entrenadores rivales de frente (herramientas/rivales.mjs)
      Promise.all([fetch(`${RUTA}/rivales.json`).then((r) => (r.ok ? r.json() : null)), cargarImagen(`${RUTA}/rivales.png`)])
        .then(([info, img]) => { this.rivales = info && entero(info.cuantos, 1, 1024) && entero(info.porFila, 1, 64) ? { info, img } : null; })
        .catch(() => { this.rivales = null; });
    }
    return this.cargando;
  }

  // ------------------------------------------------------------ mensajes del servidor

  abrir(m) {
    if (!entero(m.pelea, 1, 2 ** 31)) return;
    this.cargarRecursos();
    this.anim.cargar();
    this.anim.terminar();
    this.pelea = m.pelea;
    this.enTorneo = Boolean(m.torneo);
    this.ultimo = false;
    this.raiz.classList.remove('ultimo-pk');
    this.doble = m.estado?.doble === true;
    this.usaGba = Boolean(this.gba);
    this.rol = m.rol === 'jugador' ? 'jugador' : 'espectador';
    this.demo = m.demo === true; // la demostración de BLASCO: se mira y se cierra sola
    this.lado = m.lado === 1 ? 1 : 0;
    this.tipo = ['jugadores', 'entrenador'].includes(m.tipo) ? m.tipo : 'salvaje';
    this.estilo = Object.hasOwn(ESTILOS, m.estilo) ? m.estilo : this.tipo === 'salvaje' ? 'salvaje' : 'entrenador';
    this.terreno = this.tipo === 'jugadores' || BAJO_TECHO.has(this.estilo) || m.techo === true ? TERRENO.jugadores : TERRENO.salvaje;
    if (this.usaGba) this.gba.empezar(this.terreno, this.doble);
    const nombres = Array.isArray(m.nombres) ? m.nombres.map((n) => texto(n, 16)) : ['', ''];
    this.nombres = nombres;
    this.vista = Array.from({ length: this.doble ? 4 : 2 }, () => this.ladoVacio());
    this.campo = { clima: null, terreno: null };
    this.cola = [];
    this.etapasHechas = new WeakSet(); // cambios de características ya mostrados junto con otro
    this.espera = 0;
    this.pide = null;
    this.terminada = null;
    this.ganador = undefined;
    this.menu = null;
    this.bola = null;
    this.bolaGba = null; // la Poké Ball lanzada con la animación del juego: { pant, ok }
    this.tiro = null; // la Poké Ball de un Pokémon que sale (en el aire o a punto de abrirse)
    this.brillos = []; // los shiny que acaban de salir: [{ pant, k }] (estrellasBrillo)
    this.msg = null;
    this.esperandoTexto = '';
    this.turnoAnim = this.vista.map(() => ({ a: -1, n: 0 }));
    this.reloj = 0;
    const rival = this.tipo === 'salvaje' ? 'un Pokémon salvaje' : nombres[1 - this.lado];
    this.titulo.textContent = this.rol === 'jugador' ? `Pelea contra ${rival}` : `Mirando: ${nombres[this.lado]} contra ${rival}`;
    const mira = this.rol === 'espectador';
    this.botonSalir.className = mira ? 'salir' : 'x';
    this.botonSalir.textContent = mira ? 'Dejar de mirar (Esc)' : '×';
    this.botonSalir.title = mira ? 'Dejar de mirar' : 'Cerrar';
    this.botonSalir.setAttribute('aria-label', this.botonSalir.title);
    this.plegar.hidden = !mira;
    this.raiz.toggleAttribute('data-en-juego', !mira);
    this.botonSalir.hidden = !mira;
    this.ayuda.hidden = this.rol !== 'jugador';
    this.raiz.hidden = false;
    const eventos = Array.isArray(m.eventos) ? m.eventos : [];
    if (this.doble) this.titulo.textContent = 'Dobles · ' + nombres[0] + ' vs. ' + nombres[1];
    // al empezar tu pelea, tu personaje de espaldas entra desde la derecha y lanza tu primera Poké Ball
    let quien = 'chico';
    try { const p = this.espalda?.(); if (typeof p === 'string' && p) quien = p; } catch { /* el chico */ }
    this.entrenador = this.rol === 'jugador' && eventos.some((e) => e?.e === 'entra' && e.l === this.lado)
      ? { quien, sp: this.especieDe(quien), k: 0, lanza: null } : null;
    // el entrenador que te reta: entra de frente desde la izquierda y se va por la derecha cuando saca a su Pokémon
    // (contra otro jugador, solo si su personaje tiene dibujo de frente: rivales.json porPersonaje)
    let g = null, personaje = null;
    try { g = m.npc && entero(m.npc.s, 0, 4095) ? this.graficoNpc?.(m.npc.s) ?? null : null; } catch { /* sin sprite */ }
    if (this.tipo === 'jugadores') try { personaje = this.personajeDe?.(nombres[1 - this.lado]) ?? null; } catch { /* sin dibujo */ }
    const conFoto = this.tipo === 'entrenador' || (this.tipo === 'jugadores' && (tieneFoto(this.rivales?.info, personaje) || this.especieDe(personaje) > 0));
    this.entrenadorRival = conFoto && eventos.some((e) => e?.e === 'entra' && e.l === 1 - this.lado)
      ? { foto: m.npc?.foto, g: entero(g, 0, 65535) ? g : null, personaje: this.tipo === 'jugadores' ? personaje : typeof m.npc?.personaje === 'string' ? m.npc.personaje : null, nombre: nombres[1 - this.lado] ?? '', k: 0, sale: null } : null;
    if (this.entrenadorRival) this.entrenadorRival.sp = this.especieDe(this.entrenadorRival.personaje);
    for (const e of [this.entrenador, this.entrenadorRival]) if (e?.sp) spriteDe(e.sp); // que llegue antes de que entre
    if (eventos.length) this.cola.push(...eventos.slice(0, 500), { e: '_estado', estado: m.estado });
    else {
      this.sincronizar(m.estado);
      this.decir(`Estás mirando la pelea de ${nombres[this.lado]}.`);
    }
    if (m.pide) this.pide = m.pide;
    this.sonido.efecto('ventana');
    if (!this.ultimo) this.sonido.musica(this.musicas?.[this.estilo] ?? this.musicas?.salvaje);
    // los efectos que pide el código del juego (no el guion de la animación) se sintetizan de una vez:
    // subir y bajar una estadística, y los botes de la Poké Ball al atrapar
    for (const id of SE_DEL_CODIGO) this.sonido.prepararSe?.(id);
  }

  // Sale de la Poké Ball: crece con el destello y suena su grito (a la izquierda el tuyo, a la derecha el rival)
  saleDeLaBola(pant) {
    const v = this.vista[pant];
    if (!v?.p) return;
    v.oculto = false;
    v.ef = { tipo: 'entra', k: 0, dur: 24 };
    this.sonido.efecto('pokeball');
    const sp = v.p.sp, pan = esPropio(pant) ? -0.2 : 0.2;
    setTimeout(() => this.sonido.grito?.(sp, pan), 300);
    if (v.p.shiny) this.brillos = [...this.brillos.filter((b) => b.pant !== pant), { pant, k: 0 }];
  }

  // Un cuadro del brillo de los shiny (ver BRILLO)
  pasoBrillos() {
    for (const b of this.brillos) {
      if (b.k === BRILLO.espera) this.sonido.se?.(SE_SHINY, esPropio(b.pant) ? -1 : 1);
      b.k++;
    }
    this.brillos = this.brillos.filter((b) => b.k < FIN_BRILLO && this.vista[b.pant]?.p && !this.vista[b.pant].oculto);
  }

  pintarBrillos(g) {
    const img = this.estrellas;
    if (!img) return;
    for (const b of this.brillos) {
      const c = this.doble ? this.centroMon(b.pant) : MON[b.pant];
      for (const e of estrellasBrillo(b.k)) {
        const x = c.x + e.x, y = c.y + e.y;
        if (e.t === 0) { // la grande: tiles 0-3 (16x16)
          for (let t = 0; t < 4; t++) g.drawImage(img, t * 8, 0, 8, 8, x - 8 + (t % 2) * 8, y - 8 + Math.floor(t / 2) * 8, 8, 8);
        } else g.drawImage(img, (e.t === 1 ? 4 : 5) * 8, 0, 8, 8, x - 4, y - 4, 8, 8);
      }
    }
  }

  // Un cuadro de tu personaje y de la Poké Ball (lanzamiento.js). Lanza cuando ya llegó a su sitio; la Poké Ball
  // sale de su mano a los LANZAR.suelta cuadros, vuela hasta tu Pokémon y se abre. La del rival se abre en su sitio.
  pasoLanzar() {
    const er = this.entrenadorRival;
    if (er) {
      er.k++;
      if (er.sale !== null && xRivalEntrando(er.k) === LANZAR.rival.x) er.sale++;
      if (er.sale > LANZAR.rival.sale.cuadros) this.entrenadorRival = null;
    }
    const e = this.entrenador;
    if (e) {
      e.k++;
      if (e.lanza !== null && xEntrando(e.k) === LANZAR.x) e.lanza++;
      const anim = this.animEspalda(e);
      if (e.lanza > Math.max(LANZAR.sale.cuadros, anim ? duracionAnim(anim.lanzar) : 0)) this.entrenador = null;
    }
    const r = this.tiro;
    if (!r) return;
    if (r.rival) {
      if (r.espera && this.entrenadorRival?.sale === 0) return; // el entrenador todavía no llega a su sitio
      if (++r.k >= LANZAR.rival.abre) { this.tiro = null; this.saleDeLaBola(r.pant); }
      return;
    }
    if (r.mano && this.entrenador?.lanza !== null && (this.entrenador?.lanza ?? LANZAR.suelta) < LANZAR.suelta) return;
    r.mano = false;
    if (++r.k >= LANZAR.bola.cuadros) { this.tiro = null; this.saleDeLaBola(r.pant); }
  }

  // { quieto, lanzar } de la ROM para el personaje de espaldas, o null si no se cargó
  animEspalda(e) {
    const i = this.espaldas ? Math.max(0, this.espaldas.info.ids.indexOf(e.quien)) : -1;
    return i >= 0 ? { fila: i, ...this.espaldas.info.anims[i] } : null;
  }

  // Un personaje POKéMON entrando a la pelea (lado 0: de frente; 1: de espaldas), pisando donde pisan los entrenadores
  pintarPokemon(g, sp, lado, x, y) {
    const s = spriteDe(sp);
    if (s.listo && x > -32 && x < ANCHO + 32) g.drawImage(s.marcos[lado], Math.round(x) - 32, y - 32 + s.des[lado]);
  }

  pintarLanzar(g) {
    const er = this.entrenadorRival;
    if (er && this.rivales) {
      const R = LANZAR.rival, info = this.rivales.info, f = fotoDe(info, er);
      const x = er.sale > 0 ? xRivalSaliendo(er.sale) : xRivalEntrando(er.k);
      const sx = (f % info.porFila) * 64, sy = Math.floor(f / info.porFila) * 64;
      if (er.sp) this.pintarPokemon(g, er.sp, 0, x, R.y);
      else if (x > -32 && x < ANCHO + 32) g.drawImage(this.rivales.img, sx, sy, 64, 64, Math.round(x) - 32, R.y - 32, 64, 64);
    }
    const e = this.entrenador, anim = e ? this.animEspalda(e) : null;
    if (e && anim) {
      const lanzando = e.lanza !== null && xEntrando(e.k) === LANZAR.x;
      const x = lanzando ? xLanzando(e.lanza) : xEntrando(e.k);
      const cuadro = lanzando ? cuadroAnim(anim.lanzar, e.lanza) : anim.quieto;
      if (e.sp) this.pintarPokemon(g, e.sp, 1, x, LANZAR.y);
      else if (x > -32 && x < ANCHO + 32) g.drawImage(this.espaldas.img, cuadro * 64, anim.fila * 64, 64, 64, Math.round(x) - 32, LANZAR.y - 32, 64, 64);
    }
    const r = this.tiro;
    if (!r || r.mano || !this.iconos) return;
    const c = this.centroMon(r.pant), B = LANZAR.bola;
    const b = r.rival ? { x: c.x, y: c.y + B.abajo, giro: 0 } : vueloBola(r.k, { x0: B.x, y0: B.y, x1: c.x, y1: c.y + B.abajo });
    if (!b) return;
    const tam = ICONOS.tam, sx = (BOLA_TIRO % ICONOS.porFila) * tam, sy = Math.floor(BOLA_TIRO / ICONOS.porFila) * tam;
    g.save();
    g.translate(Math.round(b.x), Math.round(b.y));
    g.rotate(b.giro * Math.PI / 2);
    g.drawImage(this.iconos, sx, sy, tam, tam, -tam / 2, -tam / 2, tam, tam);
    g.restore();
  }

  ladoVacio() { return { p: null, equipo: [], ps: 0, ef: null, oculto: false, retraso: 0 }; }

  eventos(m) {
    if (m.pelea !== this.pelea || !Array.isArray(m.eventos)) return;
    this.esperandoTexto = '';
    if (this.doble) { this.menu = null; this.pide = null; }
    this.cola.push(...m.eventos.slice(0, 500), { e: '_estado', estado: m.estado });
  }

  pedir(m) {
    if (m.pelea !== this.pelea || !m.pide) return;
    this.esperandoTexto = '';
    this.pide = m.pide;
  }

  error(m) {
    this.cola.push({ e: 'txt', t: texto(m.texto) || 'No se puede.' });
    if (m.pide) this.pide = m.pide;
  }

  esperar(t) {
    this.esperandoTexto = texto(t) || 'Esperando al rival...';
  }

  fin(m) {
    if (m.pelea !== this.pelea) return;
    if (m.motivo === 'dejar') { this.cerrar(); return; }
    this.terminada = m;
    if (this.rol !== 'jugador') this.dejarCerrar(); // tu pelea no se cierra hasta ver cómo acabó (mostrarFin)
    if (m.motivo === 'desconexion' || m.motivo === 'error') this.cola.push({ e: 'txt', t: 'La pelea se cortó.' });
  }

  dejarCerrar() {
    this.botonSalir.hidden = false;
    this.botonSalir.className = 'salir';
    this.botonSalir.title = this.botonSalir.textContent = 'Cerrar';
    this.botonSalir.setAttribute('aria-label','Cerrar');
  }

  // El jugador dejó de mirar o cerró la ventana (la suya, solo cuando ya se vio el final)
  salir() {
    if (this.rol === 'jugador' && this.menu?.modo !== 'fin') return;
    if (this.rol === 'espectador' && !this.terminada) this.enviar({ t: 'dejar' });
    this.cerrar();
  }

  cerrar() {
    this.raiz.hidden = true;
    this.raiz.removeAttribute('data-en-juego');
    this.pelea = 0;
    this.pide = null;
    this.cola = [];
    this.menu = null;
    this.anim.terminar();
    this.gba?.terminar();
    this.alCerrar?.();
  }

  // ------------------------------------------------------------ reproducción de eventos

  // En individuales solo existe la primera columna.
  pantallaDe(l, puesto = 0) {
    if (!entero(l, 0, 1) || !entero(puesto, 0, this.doble ? 1 : 0)) return -1;
    return (l === this.lado ? 1 : 0) + 2 * puesto;
  }

  centroMon(p) {
    const v = this.vista?.[p];
    const s = v?.p ? spriteDe(v.p.sp, v.p.shiny) : null;
    const des = s?.listo ? s.des[p & 1] : 0;
    if (this.doble) return centroDoble(p, ALTURA_DOBLE[p] + des);
    return { x: MON[p].x, y: MON[p].y + des };
  }

  sincronizar(e) {
    if (!e || !Array.isArray(e.lados)) return;
    e.lados.slice(0, 2).forEach((l, i) => {
      const equipo = Array.isArray(l.equipo) ? l.equipo.filter((x) => entero(x, 0, 2)).slice(0, 6) : [];
      const activos = this.doble ? l.pareja : [l.activo];
      for (let puesto = 0; puesto < (this.doble ? 2 : 1); puesto++) {
        const v = this.vista[this.pantallaDe(i, puesto)], p = pokemonDe(activos?.[puesto]);
        v.equipo = equipo;
        if (this.doble && !p?.ps) { v.p = null; v.ps = 0; v.oculto = true; continue; }
        if (p && !(v.oculto && p.ps === 0)) {
          if (!v.p || v.p.sp !== p.sp) v.ps = p.ps;
          v.p = p;
          if (p.ps > 0) v.oculto = false;
        }
      }
    });
    if (this.enTorneo && !this.ultimo && this.vista.every(v => v.equipo.some(Boolean))
        && this.vista.some(v => v.equipo.filter(Boolean).length === 1)) {
      this.ultimo = true;
      this.raiz.classList.add('ultimo-pk');
      this.sonido.efecto('admiracion');
      if (this.musicas?.legendario) this.sonido.musica(this.musicas.legendario);
    }
    this.campo = { clima: texto(e.clima, 12) || null, terreno: texto(e.terreno, 12) || null };
  }

  // Pone un texto en la caja (se escribe letra por letra, de dos en dos líneas)
  decir(t) {
    const lineas = this.listo ? this.fuente.partir(t, 208) : [t];
    const paginas = [];
    for (let i = 0; i < lineas.length; i += 2) paginas.push(lineas.slice(i, i + 2));
    this.msg = { paginas, pagina: 0, letras: 0, quieto: 0, listo: false };
    this.registro.textContent = t;
  }

  // A / clic: termina de escribir o pasa al siguiente mensaje. Solo adelanta textos: las animaciones (entrar los
  // entrenadores, lanzar, los movimientos, la barra de PS...) siempre se ven enteras, y el texto siguiente las espera
  saltar() {
    const m = this.msg;
    if (!m || m.listo) return;
    const total = m.paginas[m.pagina].join('').length;
    if (m.letras < total) m.letras = total;
    else if (m.quieto < MANTENER) { m.quieto = MANTENER; this.sonido.efecto('seleccion'); } // pasar de texto suena (SE_SELECT)
  }

  pasoMensaje() {
    const m = this.msg;
    if (!m || m.listo) return;
    const total = m.paginas[m.pagina].join('').length;
    if (m.letras < total) { m.letras = Math.min(total, m.letras + 1); return; }
    if (++m.quieto < MANTENER) return;
    if (m.pagina + 1 < m.paginas.length) { m.pagina++; m.letras = 0; m.quieto = 0; } else m.listo = true;
  }

  get animando() { return this.usaGba ? this.gba.animando : this.anim.ocupado; }

  // ¿Todavía van entrando los entrenadores al empezar? Como en el juego, el primer texto («¡X quiere pelear!», «¡Un X
  // salvaje apareció!») sale cuando ya llegaron a su sitio; si no, con Espacio los textos se adelantaban a ellos
  entrando() {
    const e = this.entrenador, r = this.entrenadorRival;
    return Boolean((e && e.lanza === null && this.espaldas && xEntrando(e.k) > LANZAR.x)
      || (r && r.sale === null && this.rivales && xRivalEntrando(r.k) < LANZAR.rival.x));
  }

  ocupado() {
    if (this.espera > 0) return true;
    // la Poké Ball del juego: la pelea sigue cuando su código lo dice (al atraparlo, con la ball aún en el suelo)
    if (this.animando && !(this.bolaGba && !this.gba.haciendoAnim)) return true;
    if (this.bola && this.bola.k < this.bola.dur) return true;
    if (this.tiro) return true;
    if (this.brillos.length) return true;
    if (this.msg && !this.msg.listo) return true;
    return this.vista.some((v) => v.barraXp || v.retraso > 0 || (v.p && Math.abs(v.ps - v.p.ps) > 0.01) || (v.ef && v.ef.k < v.ef.dur));
  }

  aplicar(ev) {
    if (ev.e === 'parejas') { this.sincronizar(ev.estado); return; }
    const pant = this.pantallaDe(ev.l, ev.puesto);
    const v = this.vista[pant];
    switch (ev.e) {
      case 'txt': {
        const t = texto(ev.t);
        if (this.enTorneo && t === '¡Un golpe crítico!' && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
          this.lienzo.animate([{ filter:'brightness(1.8)', transform:'translateX(-4px)' },
            { transform:'translateX(4px)' }, { transform:'translateX(-2px)' }, { transform:'none', filter:'none' }], 190);
        }
        if (t) this.decir(t);
        return;
      }
      case 'entra': {
        const p = pokemonDe(ev.p);
        if (!v || !p) return;
        v.p = p; v.ps = p.ps;
        spriteDe(p.sp, p.shiny);
        // antes, su Poké Ball: la tuya vuela en arco (la primera la lanza tu personaje); la de un entrenador
        // rival aparece en su sitio; los salvajes salen sin más
        if (esPropio(pant)) {
          const e = this.entrenador, mano = Boolean(e && e.lanza === null && this.espaldas);
          if (mano) e.lanza = 0;
          this.tiro = { pant, k: 0, mano };
        } else if (this.tipo !== 'salvaje') {
          const er = this.entrenadorRival, espera = Boolean(er && er.sale === null && this.rivales);
          if (espera) er.sale = 0; // se va en cuanto llega a su sitio
          else if (er) this.entrenadorRival = null;
          this.tiro = { pant, k: 0, rival: true, espera };
        }
        if (this.tiro?.pant === pant) { v.oculto = true; return; }
        this.saleDeLaBola(pant);
        return;
      }
      case 'sale': {
        if (!v?.p) return;
        // con la escena del juego: la luz roja de la Poké Ball y el Pokémon se encoge hasta desaparecer
        // (B_ANIM_SWITCH_OUT_PLAYER_MON / OPPONENT_MON); el efecto de siempre queda para esconderlo al terminar
        this.animGba([{ tabla: 'especial', id: esPropio(pant) ? ANIM_ESPECIAL.VUELVE_JUGADOR : ANIM_ESPECIAL.VUELVE_RIVAL, pant }]);
        v.ef = { tipo: 'sale', k: 0, dur: 16 };
        return;
      }
      case 'xp': {
        if (!v?.p || !entero(ev.nv, 1, 100) || !Number.isFinite(ev.xp)) return;
        const desde = v.p.nv === ev.nv ? fraccionXp(v.p) : 0;
        const { nv, xp, inicioXp, siguienteXp } = ev;
        Object.assign(v.p, { nv, xp, inicioXp, siguienteXp });
        const hasta = fraccionXp(v.p);
        if (hasta > desde) v.barraXp = { desde, hasta, proximo: ev.proximo, k: 0, dur: Math.max(12, Math.ceil(64 * (hasta - desde))) };
        return;
      }
      case 'ps': {
        if (!v?.p || !entero(ev.ps, 0, 99999) || !entero(ev.max, 1, 99999)) return;
        const bajo = ev.ps < v.p.ps;
        v.p.ps = ev.ps; v.p.max = ev.max;
        if (bajo) {
          v.ef = { tipo: 'golpe', k: 0, dur: 20 };
          v.retraso = 20;
          this.sonido.efecto(ev.ef === 'muy' ? 'muyEficaz' : ev.ef === 'poco' ? 'noMuyEficaz' : 'eficaz');
        }
        return;
      }
      case 'est': {
        if (!v?.p) return;
        v.p.est = de(ICONO_ESTADO, ev.est) !== undefined ? ev.est : null;
        if (v.p.est) this.animGba([{ tabla: 'estado', id: de(ANIM_ESTADO, v.p.est), pant }]);
        return;
      }
      // daño o efecto de un estado al final del turno o al intentar moverse (quemadura, sueño, confusión...)
      case 'residual': {
        if (!v?.p) return;
        // Drenadoras: las bolitas van del sembrado al rival (la animación toma los dos de animArg)
        if (ev.k === 'drenadoras') {
          const origen = this.pantallaDe(1 - ev.l, ev.objetivo);
          this.animGba([{ tabla: 'general', id: ANIM.DRENADORAS, pant: origen, objetivo: pant, batalladoresEnArg: true }]);
        } else if (de(ANIM_ESTADO, ev.k) !== undefined) this.animGba([{ tabla: 'estado', id: de(ANIM_ESTADO, ev.k), pant }]);
        else if (de(ANIM_RESIDUAL, ev.k) !== undefined) this.animGba([{ tabla: 'general', id: de(ANIM_RESIDUAL, ev.k), pant }]);
        return;
      }
      case 'etapa': this.animEtapas(ev); return;
      case 'forma': {
        const p = pokemonDe(ev.p);
        if (!v || !p) return;
        const cambia = v.p && v.p.sp !== p.sp;
        let ids = de(ANIM_FORMA, ev.tipo);
        if (ev.tipo === 'fin_dinamax' && cambia) ids = [ANIM.CAMBIO_FORMA]; // el Gigamax vuelve a su forma
        // con la escena del juego: la animación cambia el sprite a mitad de camino, como en Quetzal
        let ok = false;
        if (ids && this.usaGba && v.p) {
          this.gba.ponerMons(this.monsGba());
          ok = this.gba.cambiarForma(pant, p.sp, ids.map((id) => ({ tabla: 'general', id })));
        }
        v.p = p;
        spriteDe(p.sp, p.shiny);
        if (!ok) { v.ef = { tipo: 'forma', k: 0, dur: 40 }; this.sonido.efecto('ventana'); }
        return;
      }
      case 'cae': {
        if (!v?.p) return;
        v.p.ps = 0;
        v.ef = { tipo: 'cae', k: 0, dur: 28 };
        this.sonido.grito?.(v.p.sp, esPropio(pant) ? -0.2 : 0.2, 'debil');
        this.sonido.efecto('debilitado');
        return;
      }
      case 'usa': {
        if (!v?.p) return;
        const id = entero(ev.a, 0, 4095) ? ev.a : -1;
        const t = this.turnoAnim[pant];
        t.n = t.a === id ? t.n + 1 : 0;
        t.a = id;
        const objetivo = ev.propio ? pant : this.pantallaDe(1 - ev.l, ev.objetivo);
        if (objetivo < 0) return;
        const opciones = { atacante: pant, objetivo, tipo: entero(ev.t, 0, 18) ? ev.t : 0, turno: t.n };
        if (this.usaGba) this.gba.ponerMons(this.monsGba());
        const ok = id >= 0 && (this.usaGba ? this.gba.movimiento(id, opciones) : this.anim.iniciar(id, opciones));
        if (!ok) v.ef = { tipo: 'ataca', k: 0, dur: 12 };
        return;
      }
      case 'z': {
        if (v?.p && !this.animGba([{ tabla: 'general', id: ANIM.PODER_Z, pant }])) v.ef = { tipo: 'forma', k: 0, dur: 30 };
        return;
      }
      case 'clima': {
        this.campo.clima = texto(ev.c, 12) || null;
        // al empezar o seguir el clima (fin de turno), su animación
        const id = ev.anim === true ? de(ANIM_CLIMA, ev.c) : undefined;
        if (id !== undefined) this.animGba([{ tabla: 'general', id, pant: this.vista[1].p ? 1 : this.vista.findIndex((x) => x.p && !x.oculto) }]);
        return;
      }
      case 'terreno': this.campo.terreno = texto(ev.c, 12) || null; return;
      case 'huye': this.sonido.efecto('huir'); this.espera = 20; return;
      case 'ball': {
        // la Poké Ball: el Pokémon entra en ella, cae, se sacude n veces y se abre (o se queda cerrada)
        if (!entero(ev.l, 0, 1)) return;
        const pant = this.pantallaDe(1 - ev.l), v = this.vista[pant];
        const n = entero(ev.n, 0, 3) ? ev.n : 0;
        const obj = entero(ev.obj, 1, 4095) ? ev.obj : 4, ok = ev.ok === true;
        // con la escena del juego, su propia animación (B_ANIM_BALL_THROW con ballThrowCaseId: 0-3 sacudidas, 4 atrapado)
        if (this.usaGba && v?.p) {
          this.gba.ponerMons(this.monsGba());
          if (this.gba.lanzarBall(1 - pant, pant, { objeto: obj, caso: ok ? 4 : n })) { this.bolaGba = { pant, ok }; return; }
        }
        this.bola = { obj, n, ok, k: 0, pant, dur: 44 + n * 36 + 20 };
        if (v?.p) v.ef = { tipo: 'sale', k: 0, dur: 20 };
        this.sonido.efecto('pokeball');
        return;
      }
      case 'fin':
        this.ganador = ev.g;
        // al atraparlo suena la fanfarria y luego la de atrapado, no la de victoria
        if (ev.g === this.lado && this.rol === 'jugador' && !this.bolaGba?.ok && !this.bola?.ok) this.sonido.musica(this.musicas?.[ESTILOS[this.estilo]] ?? this.musicas?.victoria);
        return;
      case '_estado': this.sincronizar(ev.estado); return;
      default:
    }
  }

  // Animaciones del juego (si se usa su escena); sin ella no hay nada que mostrar
  animGba(lista) {
    if (!this.usaGba) return false;
    this.gba.ponerMons(this.monsGba());
    return this.gba.animaciones(lista);
  }

  // Cambio de características. Si siguen otros cambios del mismo Pokémon en el mismo sentido (Danza Dragón,
  // Paz Mental, Cuerpo Maldito...), el juego muestra una sola animación para todos.
  animEtapas(ev) {
    if (this.etapasHechas.has(ev)) return;
    const pant = this.pantallaDe(ev.l, ev.puesto);
    const v = this.vista[pant];
    const stat = de(STAT_GBA, ev.s);
    if (!entero(ev.l, 0, 1) || !v?.p || stat === undefined || !entero(Math.abs(ev.n), 1, 12)) return;
    const sube = ev.n > 0;
    const mucho = Math.abs(ev.n) > 1;
    const vistos = new Set([ev.s]);
    for (const otro of this.cola) {
      if (otro?.e === 'txt') continue;
      if (otro?.e !== 'etapa' || otro.l !== ev.l || otro.puesto !== ev.puesto || otro.n > 0 !== sube || vistos.has(otro.s) || de(STAT_GBA, otro.s) === undefined) break;
      vistos.add(otro.s);
      this.etapasHechas.add(otro);
    }
    const clave = (sube ? 'sube' : 'baja') + (mucho ? 'Mucho' : '');
    const arg = vistos.size > 1 ? STAT_ANIM_VARIAS[clave] : STAT_ANIM[clave] + stat;
    this.animGba([{ tabla: 'general', id: ANIM.ETAPAS, pant, arg }]);
  }

  // Pokémon que tiene que mostrar la escena del juego (por pantalla)
  monsGba() {
    return this.vista.map((v) => (v.p && !(this.doble && v.oculto) ? { especie: v.p.sp, shiny: v.p.shiny } : null));
  }

  // Efectos simples de combate.js para la escena del juego: entrar, salir, caer, parpadear...
  efectosGba() {
    return this.vista.map((v) => {
      const ef = v.ef && v.ef.k < v.ef.dur ? v.ef : null;
      return { oculto: v.oculto || !v.p, tipo: ef?.tipo, f: ef ? ef.k / ef.dur : 1 };
    });
  }

  // Un cuadro del juego (1/60 s); dibujar: si hay que sacar la imagen de este cuadro
  paso(dibujar = true) {
    if (this.usaGba) {
      if (this.bolaGba && !this.gba.animando) { // terminó la de la Poké Ball: si lo atrapó, ya no está
        if (this.bolaGba.ok) this.vista[this.bolaGba.pant].oculto = true;
        this.bolaGba = null;
      }
      if (!this.gba.animando) this.gba.ponerMons(this.monsGba());
      this.gba.paso(this.efectosGba(), dibujar);
    } else this.anim.paso();
    this.pasoMensaje();
    if (this.espera > 0) this.espera--;
    this.pasoBola();
    this.pasoLanzar();
    this.pasoBrillos();
    for (const v of this.vista) {
      const barra = v.barraXp;
      if (barra && ++barra.k > barra.dur) {
        v.barraXp = null;
        if (v.p && barra.hasta === 1 && v.p.nv < 100) {
          v.p.nv++;
          v.p.inicioXp = v.p.xp;
          v.p.siguienteXp = barra.proximo ?? null;
        }
      }
      if (v.ef && v.ef.k < v.ef.dur) {
        v.ef.k++;
        if (v.ef.k >= v.ef.dur && (v.ef.tipo === 'sale' || v.ef.tipo === 'cae')) v.oculto = true;
      }
      if (v.retraso > 0) { v.retraso--; continue; }
      if (v.p) { // la barra baja (o sube) poco a poco, como en el juego
        const paso = Math.max(1, v.p.max / 48);
        if (v.ps > v.p.ps) v.ps = Math.max(v.p.ps, v.ps - paso);
        else if (v.ps < v.p.ps) v.ps = Math.min(v.p.ps, v.ps + paso);
      }
    }
    for (let n = 0; n < 60 && this.cola.length && !this.ocupado(); n++) {
      if (this.cola[0]?.e === 'txt' && this.entrando()) break;
      this.aplicar(this.cola.shift());
    }
    if (!this.cola.length && !this.ocupado()) {
      if (this.terminada && this.menu?.modo !== 'fin') this.mostrarFin();
      else if (this.pide && this.rol === 'jugador' && !this.terminada && !this.menu) { const p = this.pide; this.pide = null; this.abrirMenu(p); }
    }
  }

  pasoBola() {
    const b = this.bola;
    if (!b || b.k >= b.dur) return;
    b.k++;
    const sacudida = b.k - 44;
    if (sacudida >= 0 && sacudida < b.n * 36 && sacudida % 36 === 0) this.sonido.efecto('seleccion');
    if (b.k < b.dur) return;
    const v = this.vista[b.pant];
    if (b.ok) { // atrapado: la ball se queda quieta, el clic y la fanfarria
      this.sonido.se(254);
      const pelea = this.pelea;
      this.sonido.fanfarria(FANFARRIA_ATRAPADO, () => { if (this.abierta && this.pelea === pelea) this.sonido.musica(MUS_ATRAPADO); });
      return;
    }
    // se escapa: vuelve a salir
    this.bola = null;
    if (v?.p) { v.oculto = false; v.ef = { tipo: 'entra', k: 0, dur: 24 }; this.sonido.efecto('pokeball'); }
  }

  // Avanza la pelea a 60 cuadros por segundo hasta `ahora`. Si el navegador dibuja lento se ponen al día los cuadros
  // que faltan (hasta 5 s de golpe). Con la pestaña escondida lo llama el pulso de juego.js, sin sacar imágenes
  // (conImagen = false): la pelea sigue y al volver no se repite lo que ya pasó.
  avanzar(ahora, conImagen = true) {
    if (!this.abierta) return;
    if (!this.reloj) this.reloj = ahora - CUADRO;
    else if (ahora - this.reloj > 5000) this.reloj = ahora - 5000;
    const cuadros = Math.min(300, Math.floor((ahora - this.reloj) / CUADRO));
    for (let n = 0; n < cuadros; n++) { this.paso(conImagen && n === cuadros - 1); this.reloj += CUADRO; }
  }

  // Cada cuadro de pantalla: avanza y dibuja
  dibujar(ahora) {
    if (!this.abierta) return;
    this.avanzar(ahora);
    this.pintar();
  }

  // ------------------------------------------------------------ dibujo

  pintar() {
    const g = this.g;
    g.imageSmoothingEnabled = false;
    if (!this.listo) { g.fillStyle = '#000'; g.fillRect(0, 0, ANCHO, ALTO); return; }
    if (this.usaGba) {
      this.gba.pintar(g); // el clima se ve con su animación al empezar y al final de cada turno, como en el juego
    } else {
      this.pintarFondo(g);
      for (const i of this.doble ? [0, 2, 1, 3] : [0, 1]) this.pintarMon(g, i);
      this.anim.dibujar(g);
    }
    this.pintarLanzar(g);
    this.pintarBola(g);
    this.pintarBrillos(g);
    // durante las animaciones el juego esconde las cajas de PS
    if (!this.usaGba || this.gba.cajasVisibles) {
      for (let i = 0; i < this.vista.length; i++) this.pintarCaja(g, i);
    }
    this.pintarTexto(g);
    this.ponerAyuda();
    if (this.menu?.modo === 'movs') this.pintarTruco(g);
    if (this.menu?.modo === 'equipo') this.pintarEquipo(g);
    if (this.menu?.modo === 'mochila') this.pintarMochila(g);
  }

  // Icono de un objeto de la ROM centrado en (x, y)
  icono(g, id, x, y, escala = 1) {
    if (!this.iconos || !entero(id, 1, 4095)) return;
    const t = ICONOS.tam, sx = (id % ICONOS.porFila) * t, sy = Math.floor(id / ICONOS.porFila) * t;
    if (sy + t > this.iconos.height) return;
    g.drawImage(this.iconos, sx, sy, t, t, Math.round(x - (t * escala) / 2), Math.round(y - (t * escala) / 2), t * escala, t * escala);
  }

  pintarBola(g) {
    const b = this.bola;
    if (!b || !this.iconos) return;
    const c = this.centroMon(b.pant), suelo = c.y + 20;
    let y = c.y, ang = 0;
    if (b.k < 20) y = c.y; // se abre y el Pokémon entra
    else if (b.k < 44) { const f = (b.k - 20) / 24; y = c.y + (suelo - c.y) * f - Math.sin(f * Math.PI) * 10; } // cae y rebota
    else {
      y = suelo;
      const s = b.k - 44;
      if (s < b.n * 36 && s % 36 < 20) ang = Math.sin(((s % 36) / 20) * Math.PI * 2) * 0.45;
    }
    const t = ICONOS.tam, sx = (b.obj % ICONOS.porFila) * t, sy = Math.floor(b.obj / ICONOS.porFila) * t;
    g.save();
    g.translate(Math.round(c.x), Math.round(y));
    g.rotate(ang);
    g.drawImage(this.iconos, sx, sy, t, t, -t / 2, -t / 2, t, t);
    g.restore();
  }

  // La mochila: el icono grande del objeto a la izquierda y la lista a la derecha, como la del juego
  pintarMochila(g) {
    const F = this.fuente, menu = this.menu, oscuro = this.colores.menu, lista = menu.pide.mochila;
    g.fillStyle = '#f8e8a8';
    g.fillRect(0, 0, ANCHO, 112);
    g.fillStyle = '#d8b068';
    g.fillRect(0, 0, 80, 112);
    g.fillStyle = '#f8f8f8';
    g.fillRect(84, 4, 152, 104);
    const o = lista[menu.cursor];
    if (o) this.icono(g, o.id, 40, 48, 2);
    F.escribir(g, 'MOCHILA', 40, 88, { colores: oscuro, alinear: 'centro' });
    let desde = menu.desde ?? 0; // la lista se recorre para que el cursor siempre se vea
    if (menu.cursor < desde) desde = menu.cursor;
    if (menu.cursor >= desde + FILAS_MOCHILA) desde = menu.cursor - FILAS_MOCHILA + 1;
    menu.desde = desde;
    lista.slice(menu.desde, menu.desde + FILAS_MOCHILA).forEach((x, k) => {
      const y = 6 + k * 14;
      F.escribir(g, texto(x.n, 14), 104, y, { colores: oscuro });
      if (x.c) F.escribir(g, `×${x.c}`, 232, y, { colores: oscuro, alinear: 'derecha' }); // con cuenta: los que te quedan
      if (menu.desde + k === menu.cursor) F.escribir(g, '▶', 94, y, { colores: oscuro });
    });
  }

  pintarFondo(g) {
    const f = this.anim.fondo;
    if (f) {
      const w = f.img.width, h = f.img.height;
      const x0 = -(((f.x % w) + w) % w), y0 = -(((f.y % h) + h) % h);
      for (let y = y0; y < ALTO; y += h) for (let x = x0; x < ANCHO; x += w) g.drawImage(f.img, x, y);
    } else g.drawImage(this.img.fondos, 0, this.terreno * 160, ANCHO, 160, 0, 0, ANCHO, 160);
    const tinte = this.anim.tinteFondo;
    if (tinte) { g.globalAlpha = tinte.a; g.fillStyle = `rgb(${tinte.color.join(',')})`; g.fillRect(0, 0, ANCHO, ALTO); }
    if (this.anim.oscuro > 0) { g.globalAlpha = this.anim.oscuro; g.fillStyle = '#000'; g.fillRect(0, 0, ANCHO, ALTO); }
    g.globalAlpha = 1;
    this.pintarClima(g);
  }

  // Un velo del color del clima sobre el campo, para que se note que sigue activo
  pintarClima(g) {
    const clima = { lluvia: [40, 60, 110, 0.25], sol: [255, 200, 80, 0.15], arena: [180, 140, 70, 0.25], granizo: [220, 230, 255, 0.25], nieve: [220, 230, 255, 0.25] }[this.campo.clima];
    if (clima) { g.fillStyle = `rgba(${clima.join(',')})`; g.fillRect(0, 0, ANCHO, 112); }
  }

  pintarMon(g, pant) {
    const v = this.vista[pant];
    if (!v.p || v.oculto) return;
    const t = this.anim.mon[pant];
    if (t.oculto) return;
    const s = spriteDe(v.p.sp, v.p.shiny);
    if (!s.listo) return;
    const marco = s.marcos[pant & 1];
    const c = this.centroMon(pant);
    const ef = v.ef && v.ef.k < v.ef.dur ? v.ef : null;
    const f = ef ? ef.k / ef.dur : 1;
    let escala = v.p.dmax ? 1.25 : 1, dy = 0, dx = 0, blanco = 0;
    if (ef?.tipo === 'entra') { escala *= Math.max(0.1, f); blanco = 1 - f; }
    if (ef?.tipo === 'sale') { escala *= 1 - f; blanco = f; }
    if (ef?.tipo === 'cae') dy = f * 64;
    if (ef?.tipo === 'golpe' && Math.floor(ef.k / 4) % 2 === 0) return; // parpadea al recibir el golpe
    if (ef?.tipo === 'forma') blanco = Math.sin(f * Math.PI);
    if (ef?.tipo === 'ataca') dx = Math.sin(f * Math.PI) * 8 * (esPropio(pant) ? 1 : -1);
    let fuente = marco;
    const tinte = blanco > 0.05 ? { color: [255, 255, 255], a: blanco } : t.tinte;
    if (tinte) fuente = this.anim.tintar(marco, tinte);
    g.save();
    if (ef?.tipo === 'cae') { g.beginPath(); g.rect(0, 0, ANCHO, c.y + 32); g.clip(); }
    if (v.p.dmax) g.filter = 'drop-shadow(0 0 2px #ff3048)';
    else if (v.p.tera !== null) g.filter = `drop-shadow(0 0 1px ${COLOR_TIPO[v.p.tera]})`;
    g.translate(Math.round(c.x + t.x2 + dx), Math.round(c.y + t.y2 + dy + (escala !== 1 ? 32 * (1 - escala) : 0)));
    if (t.rot) g.rotate(-(t.rot / 65536) * Math.PI * 2);
    g.scale(escala * t.xs / 256, escala * t.ys / 256);
    g.drawImage(fuente, -32, -32);
    g.restore();
  }

  pintarGenero(g, sexo, x, y) {
    if (!sexo) return;
    const filas = sexo === '♀' ? ['01110','10001','10001','01110','00100','01110','00100']
      : ['000111','000011','000101','011000','100100','100100','011000'];
    g.fillStyle = sexo === '♀' ? '#d82456' : '#1768ba';
    filas.forEach((fila,j) => [...fila].forEach((bit,k) => { if (bit === '1') g.fillRect(x+k,y+j,1,1); }));
  }

  pintarCaja(g, i) {
    const v = this.vista[i];
    const p = v.oculto ? null : v.p;
    if (!p) return;
    const c = (this.doble ? CAJA_DOBLE : CAJA)[i], ps = this.img.ps, F = this.fuente, oscuro = this.colores.menu;
    const propia = esPropio(i), compacta = this.doble && propia;
    if (this.doble) {
      // Juntar las dos filas sin escalar los píxeles del marco ni la barra de experiencia.
      g.drawImage(ps, 0, c.fy, 104, 13, c.x, c.y, 104, 13);
      const alto = propia ? 7 : 14;
      g.drawImage(ps, 0, c.fy + 16, 104, alto, c.x, c.y + 13, 104, alto);
      if (propia) g.drawImage(ps, 0, 31, 104, 7, c.x, c.y + 20, 104, 7);
    } else g.drawImage(ps, 0, c.fy, 128, c.h, c.x, c.y, 128, c.h);
    const fila = c.y + (this.doble ? 1 : 3);
    const espacio = c.nivel - c.nombre - (p.genero ? 9 : 0), nombre = F.ajustar(p.n.replace(/[♀♂]$/, ''), espacio);
    F.escribir(g, nombre.texto, c.x + c.nombre, fila, { fuente: nombre.fuente, colores: oscuro });
    this.pintarGenero(g, p.genero, c.x + c.nombre + espacio + 1, fila + 4);
    const nv = String(p.nv);
    const xNv = c.x + c.nivel + 5 * (3 - nv.length);
    // icono de megaevolución, Dinamax o teratipo: va en el lugar del «Nv», como en el juego
    const icono = p.tera !== null ? [this.img.botones, (p.tera % 8) * 16, 64 + Math.floor(p.tera / 8) * 16] : p.mega ? [ps, 0, 120] : p.dmax ? [ps, 16, 120] : null;
    F.escribir(g, icono ? nv : NV + nv, icono ? xNv + F.ancho(NV, 'pequena') : xNv, fila, { fuente: 'pequena', colores: oscuro });
    if (icono) g.drawImage(...icono, 16, 16, xNv, fila - 4, 16, 16);
    const by = c.y + (this.doble ? 13 : 16), fin = c.x + c.barra + 64;
    const cifras = `${Math.ceil(v.ps)}/${p.max}`;
    const pequeno = { fuente: 'pequena', colores: oscuro, alinear: 'derecha' };
    const mov = this.menu?.modo === 'movs' ? this.menu.cursor : this.menu?.accion?.i;
    const factor = this.doble && !propia ? this.menu?.pide?.movs?.[mov]?.ambos?.[i >> 1] : null;
    const ancho = this.doble && p.est ? 32 : compacta ? 40 : 48;
    if (compacta) {
      const n = p.est || F.ancho(cifras, 'pequena') > 39 ? String(Math.ceil(v.ps)) : cifras;
      F.escribir(g, n, fin - ancho - 3, by - 3, pequeno);
    } else if (factor != null) {
      const colores = factor > 1 ? [[0, 120, 72], [168, 224, 160]] : factor < 1 ? [[192, 56, 40], [248, 184, 144]] : oscuro;
      F.escribir(g, '×' + factor, fin - ancho - 3, by - 3, { ...pequeno, colores });
    }
    if (p.est) {
      const k = ICONO_ESTADO[p.est];
      g.drawImage(ps, (k % 5) * 24, 104 + Math.floor(k / 5) * 8, 24, 8, c.x + c.estado, by, 24, 8);
    }
    if (compacta || factor != null || (this.doble && p.est)) g.drawImage(ps, 0, 96, 2, 8, fin - ancho - 2, by, 2, 8);
    else if (!p.est) g.drawImage(ps, 0, 96, 16, 8, fin - ancho - 16, by, 16, 8);
    const llenos = v.ps <= 0 ? 0 : limitar(Math.ceil(ancho * v.ps / p.max), 1, ancho);
    const col = llenos > ancho / 2 ? 0 : llenos > ancho / 5 ? 1 : 2;
    for (let t = 0; t < ancho; t += 8) {
      const k = limitar(llenos - t, 0, 8);
      g.drawImage(ps, 16 + col * 16, 96, 8, 8, fin - ancho + t, by, 8, 8);
      if (k) g.drawImage(ps, 24 + col * 16, 96, k, 8, fin - ancho + t, by, k, 8);
    }
    if (propia) {
      const b = v.barraXp;
      pintarXp(g, c.x + 32, c.y + (compacta ? 24 : 35), b ? b.desde + (b.hasta - b.desde) * b.k / b.dur : fraccionXp(p));
      if (!compacta) F.escribir(g, cifras, fin, c.y + 20, pequeno);
    }
    if (this.doble && this.menu?.pide) {
      const objetivo = this.menu.modo === 'objetivo';
      const elegido = objetivo ? this.menu.cursor * 2 : this.menu.pide.puesto * 2 + 1;
      if (i === elegido) {
        const x = propia ? c.x + 2 : c.x + 98;
        this.flecha(g, x, c.y + 12, propia ? 1 : -1);
        if (objetivo) this.flecha(g, this.centroMon(i).x, 6, 0);
      }
    }
  }

  // Cursor de selección con borde claro y oscuro para que se vea en cualquier terreno.
  flecha(g, x, y, dir) {
    g.save();
    g.translate(x, y);
    g.rotate(-dir * Math.PI / 2);
    for (const [r, dy, color] of [[7, -4, '#383848'], [5, -3, '#ffffff'], [3, -2, '#f85838']]) {
      g.fillStyle = color;
      for (let k = 0; k <= r; k++) g.fillRect(k - r, dy + k, 2 * (r - k) + 1, 1);
    }
    g.restore();
  }

  tira(g, cual) {
    g.drawImage(this.img.caja, 0, cual + 112, ANCHO, 48, 0, 112, ANCHO, 48);
  }

  pintarTexto(g) {
    const F = this.fuente, modo = this.menu?.modo;
    if (modo === 'accion' || modo === 'confirmar' || modo === 'objetivo') return this.pintarAccion(g);
    if (modo === 'movs') return this.pintarMovs(g);
    this.tira(g, TIRA.mensaje);
    const m = this.msg;
    if (modo === 'mochila') {
      const o = this.menu.pide.mochila[this.menu.cursor];
      F.escribir(g, o?.clase === 'ball' ? 'Para atrapar al POKéMON salvaje.' : 'Para curar a uno de tu equipo.', 16, 121, { colores: this.colores.mensaje });
      F.escribir(g, 'Z: usar · X: volver', 16, 137, { colores: this.colores.mensaje });
      return;
    }
    if (modo === 'equipo') {
      const x = this.menu.pide.equipo[this.menu.cursor];
      const objeto = this.menu.objeto;
      const l1 = objeto ? '¿A quién se lo das?' : this.menu.obligado ? '¿Quién sale ahora?' : 'Elige un POKéMON.';
      const l2 = objeto ? texto(objeto.n, 24) : x ? [texto(x.hab, 24), texto(x.objeto, 24)].filter(Boolean).join(' · ') : '';
      F.escribir(g, l1, 16, 121, { colores: this.colores.mensaje });
      F.escribir(g, l2, 16, 137, { colores: this.colores.mensaje });
      return;
    }
    if (m && (!m.listo || !this.esperandoTexto)) {
      let quedan = m.letras;
      m.paginas[m.pagina].forEach((linea, k) => {
        F.escribir(g, linea, 16, 121 + k * 16, { colores: this.colores.mensaje, limite: quedan });
        quedan -= linea.length;
      });
    } else if (this.esperandoTexto) F.escribir(g, this.esperandoTexto, 16, 121, { colores: this.colores.mensaje });
  }

  pintarAccion(g) {
    const F = this.fuente, menu = this.menu, oscuro = this.colores.menu;
    this.tira(g, TIRA.accion);
    let lineas, opciones;
    if (menu.modo === 'objetivo') {
      const m = menu.pide.movs[menu.accion.i];
      const nombre = (menu.accion.z && m.z) || (menu.accion.dinamax && m.dmax) || m.n;
      lineas = [nombre, '¿A quién?'];
      opciones = menu.pide.objetivos.map(n => [n, true]);
    } else if (menu.modo === 'confirmar') {
      lineas = F.partir(menu.pregunta, 100);
      opciones = [['SÍ', true], ['NO', true]];
    } else {
      lineas = ['¿Qué hará', `${menu.pide.nombre || this.vista[1].p?.n || 'tu POKéMON'}?`];
      opciones = [['LUCHA', true], ['MOCHILA', this.hayMochila(menu.pide)], ['POKéMON', true], ['HUIR', true]];
    }
    lineas.slice(0, 2).forEach((l, k) => {
      const corta = this.doble && F.ancho(l) > 104;
      F.escribir(g, l, 12, 121 + k * 16 + (corta ? 2 : 0), { fuente: corta ? 'pequena' : 'normal', colores: this.colores.mensaje });
    });
    const pos = menu.modo !== 'accion' ? [[136, 121], [136, 137]] : POS_ACCION;
    opciones.forEach(([n, ok], k) => F.escribir(g, n, pos[k][0], pos[k][1], { colores: ok ? oscuro : GRIS }));
    const [cx, cy] = pos[menu.cursor];
    F.escribir(g, '▶', cx - 8, cy, { colores: oscuro });
  }

  // Lo que dice el botón del movimiento i según la mecánica elegida
  movMostrado(m) {
    const truco = this.menu.truco;
    if (truco === 'z') return m.z ? { n: m.z, ok: m.ok } : { n: m.n, ok: false };
    if (truco === 'dinamax' && m.dmax) return { n: m.dmax, ok: m.pp > 0 };
    return { n: m.n, ok: m.ok };
  }

  // Debajo de la pantalla: al elegir movimiento, el señalado (clase, potencia, precisión y su descripción); si no, las teclas
  ponerAyuda() {
    let t = AYUDA;
    const m = this.menu?.modo === 'movs' ? this.menu.pide.movs[this.menu.cursor] : null;
    if (m && this.infoMovs) {
      const info = (entero(m.id, 1, 4095) && this.infoMovs.lista[m.id]) || this.infoMovs.porNombre.get(m.n);
      if (info) t = lineaMov(info);
    }
    if (t !== this.textoAyuda) { this.textoAyuda = t; this.ayuda.textContent = t; }
  }

  pintarMovs(g) {
    const F = this.fuente, menu = this.menu, oscuro = this.colores.menu;
    this.tira(g, TIRA.movs);
    const movs = menu.pide.movs;
    for (let i = 0; i < 4; i++) {
      const m = movs[i];
      const [x, y] = POS_MOV[i];
      if (!m) { F.escribir(g, '-', x, y, { colores: oscuro }); continue; }
      const { n, ok } = this.movMostrado(m);
      const nombre = texto(n, 24).toUpperCase();
      const colores = ok ? oscuro : GRIS;
      if (F.ancho(nombre) <= 70) F.escribir(g, nombre, x, y, { colores });
      else F.escribir(g, nombre, x, y + 3, { fuente: 'pequena', colores });
    }
    const [cx, cy] = POS_MOV[menu.cursor];
    F.escribir(g, '▶', cx - 8, cy, { colores: oscuro });
    const m = movs[menu.cursor];
    if (!m) return;
    const valor = n => n == null ? 'Estado' : n === 0 ? 'Inmune' : (n > 1 ? 'Muy eficaz' : n < 1 ? 'Poco eficaz' : 'Normal') + ' x' + n;
    if (!this.doble) {
      g.fillStyle = '#10243e'; g.fillRect(112, 0, 128, 13);
      F.escribir(g, valor(m.eficacia), 176, -1, { fuente: 'pequena', colores: this.colores.mensaje, alinear: 'centro' });
    }
    const fr = m.max ? m.pp / m.max : 0;
    const colPp = m.pp === 0 ? [[230, 65, 65], [255, 205, 205]] : fr <= 0.25 ? [[230, 130, 50], [255, 222, 189]] : fr <= 0.5 ? [[214, 180, 0], [255, 240, 170]] : oscuro;
    F.escribir(g, 'PP', 168, 121, { colores: oscuro });
    F.escribir(g, `${m.pp}/${m.max}`, 233, 121, { colores: colPp, alinear: 'derecha' });
    const tipo = `TIPO/${(TIPOS[m.t] || '???').toUpperCase()}`;
    if (F.ancho(tipo) <= 68) F.escribir(g, tipo, 168, 137, { colores: oscuro });
    else F.escribir(g, tipo, 168, 140, { fuente: 'pequena', colores: oscuro });
  }

  // Botón de megaevolución / Z / Dinamax / Tera (en el juego se enciende con START; aquí con E o con un clic).
  // Solo salen los que ya tienes: en la historia cada uno se desbloquea con su objeto clave (ver servidor/trucos.mjs)
  trucosDisponibles(pide) {
    return TRUCOS.filter((k) => (k === 'tera' ? entero(pide.tera, 0, 18) : k === 'mega' ? Boolean(pide.mega) : pide[k] === true));
  }

  pintarTruco(g) {
    const lista = this.trucosDisponibles(this.menu.pide);
    if (!lista.length) return;
    const actual = this.menu.truco || lista[0];
    const col = TRUCOS.indexOf(actual);
    const { x, y, tam } = this.doble ? BOTON_DOBLE : BOTON_TRUCO;
    g.drawImage(this.img.botones, col * 32, this.menu.truco ? 32 : 0, 32, 32, x, y, tam, tam);
    // la tecla, en una etiqueta junto al botón
    g.fillStyle = '#283840';
    g.fillRect(x + tam - 7, y + tam - 11, 9, 10);
    this.fuente.escribir(g, 'E', x + tam - 5, y + tam - 14, { fuente: 'pequena', colores: this.colores.mensaje });
  }

  pintarEquipo(g) {
    const F = this.fuente, ps = this.img.ps, menu = this.menu, oscuro = this.colores.menu;
    g.fillStyle = '#305860';
    g.fillRect(0, 0, ANCHO, 112);
    menu.pide.equipo.slice(0, 6).forEach((x, i) => {
      const [px, py] = POS_EQUIPO[i];
      const elegido = menu.cursor === i;
      g.fillStyle = elegido ? '#f86848' : '#284048';
      g.fillRect(px, py, 116, 35);
      if (menu.objeto) g.fillStyle = this.sirveMedicina(menu.objeto, x) ? '#f8f8f8' : '#c8d0c8';
      else g.fillStyle = !x.ok && !x.activo ? (x.ps <= 0 ? '#d8b0a8' : '#c8d0c8') : x.activo ? '#f8f0c8' : '#f8f8f8';
      g.fillRect(px + 1, py + 1, 114, 33);
      if (entero(x.sp, 1, 4095)) {
        const s = spriteDe(x.sp, x.shiny === true);
        if (s.listo) g.drawImage(s.marcos[0], 0, 0, 64, 64, px + 1, py + 2, 32, 32);
      }
      F.escribir(g, texto(x.n, 12), px + 34, py, { colores: oscuro });
      F.escribir(g, NV + (entero(x.nv, 1, 100) ? x.nv : 1), px + 34, py + 18, { fuente: 'pequena', colores: oscuro });
      const est = de(ICONO_ESTADO, x.est);
      if (est !== undefined) g.drawImage(ps, (est % 5) * 24, 104 + Math.floor(est / 5) * 8, 24, 8, px + 34, py + 26, 24, 8);
      const max = entero(x.max, 1, 99999) ? x.max : 1, cur = entero(x.ps, 0, 99999) ? Math.min(x.ps, max) : 0;
      const llenos = cur <= 0 ? 0 : limitar(Math.ceil((48 * cur) / max), 1, 48);
      const col = llenos > 24 ? 0 : llenos > 9 ? 1 : 2;
      const bx = px + 50, by = py + 19;
      g.drawImage(ps, 0, 96, 16, 8, bx, by, 16, 8);
      for (let t = 0; t < 6; t++) {
        const k = limitar(llenos - t * 8, 0, 8);
        g.drawImage(ps, 16 + col * 16, 96, 8, 8, bx + 16 + t * 8, by, 8, 8);
        if (k) g.drawImage(ps, 24 + col * 16, 96, k, 8, bx + 16 + t * 8, by, k, 8);
      }
      F.escribir(g, `${cur}/${max}`, px + 114, py + 25, { fuente: 'pequena', colores: oscuro, alinear: 'derecha' });
    });
  }

  // ------------------------------------------------------------ menús

  abrirMenu(pide) {
    if (pide.tipo === 'cambio') { this.menu = { modo: 'equipo', pide, cursor: this.primerLibre(pide), obligado: true }; return; }
    if (pide.forzado) { this.elegir({ tipo: 'mov', i: Math.max(0, pide.movs.findIndex((m) => m.ok)) }); return; }
    this.menu = { modo: 'accion', pide, cursor: 0 };
    this.registro.textContent = `¿Qué hará ${pide.nombre || this.vista[1].p?.n || 'tu Pokémon'}? Lucha, ${this.hayMochila(pide) ? 'mochila, ' : ''}Pokémon o huir.`;
  }

  hayMochila(pide) { return Array.isArray(pide?.mochila) && pide.mochila.length > 0; }

  // La lista que manda el servidor, limpia
  mochilaDe(pide) {
    return (Array.isArray(pide?.mochila) ? pide.mochila : []).slice(0, 40)
      .filter((o) => o && entero(o.id, 1, 4095))
      .map((o) => ({ id: o.id, n: texto(o.n, 18) || '?', clase: o.clase === 'ball' ? 'ball' : 'medicina', c: entero(o.c, 1, 999) ? o.c : null }));
  }

  // ¿Se le puede dar esta medicina al Pokémon x del equipo? (el servidor lo vuelve a revisar)
  sirveMedicina(objeto, x) {
    if (!x) return false;
    const revivir = /revivir|revive/i.test(objeto.n);
    return revivir ? x.ps <= 0 : x.ps > 0;
  }

  primerLibre(pide) {
    return Math.max(0, pide.equipo.findIndex((x) => x.ok));
  }

  elegir(a) {
    const pide = this.menu?.pide;
    if (this.doble && a.tipo === 'mov' && a.objetivo == null && !pide?.sinTutela && pide?.movs[a.i]?.dirigido && pide.objetivos.every(Boolean)) {
      this.menu = { modo:'objetivo', cursor:0, pide, anterior:this.menu, accion:a };
      return;
    }
    this.menu = null;
    this.msg = null;
    this.esperandoTexto = this.tipo === 'jugadores' ? 'Esperando al rival...' : '';
    this.sonido.efecto('seleccion');
    this.enviar({ t: 'accion', a });
  }

  mostrarFin() {
    if (this.demo) { this.cerrar(); return; }
    const m = this.terminada;
    let t = 'La pelea terminó.';
    if (m.motivo === 'huida') t = '¡Escapaste sin problemas!';
    else if (m.motivo === 'captura') t = this.rol === 'jugador' && m.ganador === this.lado ? '¡Lo atrapaste! Ya está en tu equipo.' : 'Lo atraparon.';
    else if (this.rol === 'jugador' && m.ganador === this.lado) t = '¡Ganaste!';
    else if (this.rol === 'jugador' && entero(m.ganador, 0, 1)) t = 'Perdiste...';
    else if (entero(m.ganador, 0, 1)) t = `Ganó ${this.nombres[m.ganador] === 'Salvaje' ? 'el POKéMON salvaje' : this.nombres[m.ganador]}.`;
    this.menu = { modo: 'fin' };
    this.dejarCerrar();
    this.esperandoTexto = '';
    this.decir(`${t}\nPulsa Z o Enter para salir.`);
  }

  // A en cada menú
  aceptar() {
    const menu = this.menu;
    if (!menu) { this.saltar(); return; }
    const pide = menu.pide;
    switch (menu.modo) {
      case 'accion':
        if (menu.cursor === 0 && pide.sinTutela) this.elegir({ tipo: 'mov', i: 0 }); // (en el PALACIO BATALLA eligen ellos)
        else if (menu.cursor === 0) { this.menu = { modo: 'movs', pide, cursor: Math.max(0, pide.movs.findIndex((m) => m.ok)), truco: null }; this.sonido.efecto('seleccion'); }
        else if (menu.cursor === 1) {
          if (!this.hayMochila(pide)) { this.sonido.efecto('choque'); return; }
          this.menu = { modo: 'mochila', pide: { ...pide, mochila: this.mochilaDe(pide) }, cursor: 0, desde: 0 };
          this.sonido.efecto('seleccion');
        }
        else if (menu.cursor === 2) { this.menu = { modo: 'equipo', pide, cursor: this.primerLibre(pide), obligado: false }; this.sonido.efecto('seleccion'); }
        else if (menu.cursor === 3) {
          if (pide.huir) this.elegir({ tipo: 'huir' });
          else this.menu = { modo: 'confirmar', pide, cursor: 1, pregunta: pide.multa > 0 ? `¿Rendirte?\nPierdes ${pide.multa}$` : '¿Seguro que quieres rendirte?', si: () => this.elegir({ tipo: 'rendirse' }) };
        }
        return;
      case 'objetivo': return this.elegir({...menu.accion, objetivo:menu.cursor});
      case 'confirmar':
        if (menu.cursor === 0) menu.si();
        else this.menu = { modo: 'accion', pide, cursor: 3 };
        return;
      case 'movs': {
        const todos = pide.movs.every((m) => !m.ok);
        if (todos) { this.elegir({ tipo: 'mov', i: -1 }); return; } // Forcejeo
        const m = pide.movs[menu.cursor];
        if (!m || !this.movMostrado(m).ok) { this.sonido.efecto('choque'); return; }
        const trucos = { mega: false, z: false, dinamax: false, tera: false };
        if (menu.truco) trucos[menu.truco] = true;
        this.elegir({ tipo: 'mov', i: menu.cursor, ...trucos });
        return;
      }
      case 'mochila': {
        const o = pide.mochila[menu.cursor];
        if (!o) return;
        if (o.clase === 'ball') { this.elegir({ tipo: 'objeto', obj: o.id }); return; }
        this.menu = { modo: 'equipo', pide, cursor: Math.max(0, pide.equipo.findIndex((x) => this.sirveMedicina(o, x))), obligado: false, objeto: o, cursorMochila: menu.cursor };
        this.sonido.efecto('seleccion');
        return;
      }
      case 'equipo': {
        const x = pide.equipo[menu.cursor];
        if (menu.objeto) {
          if (!this.sirveMedicina(menu.objeto, x)) { this.sonido.efecto('choque'); return; }
          this.elegir({ tipo: 'objeto', obj: menu.objeto.id, i: menu.cursor });
          return;
        }
        if (!x || !x.ok || (!menu.obligado && !pide.puedeCambiar)) {
          this.sonido.efecto('choque');
          if (x?.ok && texto(pide.noCambia)) { this.error({ texto: pide.noCambia, pide }); this.menu = null; } // Sombra Trampa, Atadura... y vuelve al menú
          return;
        }
        this.elegir({ tipo: 'cambio', i: menu.cursor });
        return;
      }
      case 'fin': this.cerrar(); return;
      default:
    }
  }

  // B en cada menú
  cancelar() {
    const menu = this.menu;
    if (!menu) { if (this.rol === 'espectador') this.salir(); else this.saltar(); return; }
    if (menu.modo === 'objetivo') { this.menu = menu.anterior; return; }
    if (menu.modo === 'equipo' && menu.objeto) this.menu = { modo: 'mochila', pide: menu.pide, cursor: menu.cursorMochila || 0, desde: 0 };
    else if (menu.modo === 'mochila') this.menu = { modo: 'accion', pide: menu.pide, cursor: 1 };
    else if (menu.modo === 'movs' || (menu.modo === 'equipo' && !menu.obligado)) this.menu = { modo: 'accion', pide: menu.pide, cursor: menu.modo === 'movs' ? 0 : 2 };
    else if (menu.modo === 'confirmar') this.menu = { modo: 'accion', pide: menu.pide, cursor: 3 };
    else if (menu.modo === 'fin') this.cerrar();
  }

  mover(dx, dy) {
    const menu = this.menu;
    if (!menu) return;
    if (menu.modo === 'accion' || menu.modo === 'movs') {
      let c = menu.cursor;
      if (dx) c ^= 1;
      if (dy) c ^= 2;
      if (menu.modo === 'movs' && !menu.pide.movs[c]) return;
      menu.cursor = c;
    } else if (menu.modo === 'confirmar' || menu.modo === 'objetivo') {
      if (dy || dx) menu.cursor ^= 1;
    } else if (menu.modo === 'mochila') {
      const n = menu.pide.mochila.length;
      if (n) menu.cursor = (menu.cursor + dy + dx * FILAS_MOCHILA + n * 8) % n;
    } else if (menu.modo === 'equipo') {
      const n = Math.max(1, menu.pide.equipo.length);
      let c = menu.cursor + dx + dy * 2;
      if (c < 0 || c >= n) return;
      menu.cursor = c;
    }
  }

  cambiarTruco() {
    const menu = this.menu;
    if (menu?.modo !== 'movs') return;
    const lista = this.trucosDisponibles(menu.pide);
    if (!lista.length) return;
    const i = menu.truco ? lista.indexOf(menu.truco) : -1;
    menu.truco = i + 1 < lista.length ? lista[i + 1] : null;
    this.sonido.efecto('seleccion');
  }

  clic(e) {
    if (!this.abierta) return;
    this.sonido.activar?.();
    const r = this.lienzo.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * ANCHO, y = ((e.clientY - r.top) / r.height) * ALTO;
    const menu = this.menu;
    const dentro = (x0, y0, w, h) => x >= x0 && x < x0 + w && y >= y0 && y < y0 + h;
    if (!menu || menu.modo === 'fin') { if (menu) this.aceptar(); else this.saltar(); return; }
    if (menu.modo === 'objetivo') {
      // El menú, la ficha y el propio Pokémon eligen el mismo puesto.
      let k = [0, 1].findIndex((puesto) => {
        const c = CAJA_DOBLE[2 * puesto];
        return dentro(c.x, c.y + 2, 100, 23) || dentro(124, 118 + 17 * puesto, 112, 17);
      });
      if (k < 0 && dentro(116, 0, 121, CAJA_DOBLE[1].y + 2)) {
        k = x < (this.centroMon(0).x + this.centroMon(2).x) / 2 ? 0 : 1;
      }
      if (k >= 0) { menu.cursor = k; this.aceptar(); }
      return;
    }
    if (menu.modo === 'accion' || menu.modo === 'confirmar') {
      const pos = menu.modo !== 'accion' ? [[136, 121], [136, 137]] : POS_ACCION;
      const k = pos.findIndex(([px, py]) => dentro(px - 8, py - 1, 56, 16));
      if (k >= 0) { menu.cursor = k; this.aceptar(); }
      return;
    }
    if (menu.modo === 'movs') {
      const boton = this.doble ? BOTON_DOBLE : BOTON_TRUCO;
      if (dentro(boton.x, boton.y, boton.tam, boton.tam)) { this.cambiarTruco(); return; }
      const k = POS_MOV.findIndex(([px, py]) => dentro(px - 8, py - 1, 72, 16));
      if (k >= 0 && menu.pide.movs[k]) { menu.cursor = k; this.aceptar(); return; }
      if (y < 112) this.cancelar();
      return;
    }
    if (menu.modo === 'mochila') {
      const fila = Math.floor((y - 4) / 14);
      if (x >= 84 && fila >= 0 && fila < FILAS_MOCHILA && menu.desde + fila < menu.pide.mochila.length) { menu.cursor = menu.desde + fila; this.aceptar(); return; }
      if (y >= 112) this.cancelar();
      return;
    }
    if (menu.modo === 'equipo') {
      const k = POS_EQUIPO.findIndex(([px, py]) => dentro(px, py, 116, 35));
      if (k >= 0 && k < menu.pide.equipo.length) { menu.cursor = k; this.aceptar(); return; }
      if (y >= 112) this.cancelar();
    }
  }

  // Teclas dentro de la ventana. Devuelve true si la usó.
  tecla(e) {
    if (!this.abierta) return false;
    const c = e.code;
    const paso = MOVER_MENU[c];
    if (paso) { this.mover(...paso); return true; }
    if (e.repeat) return true;
    if (c === 'KeyZ' || c === 'Enter' || c === 'NumpadEnter' || c === 'Space') { this.aceptar(); return true; }
    if (c === 'KeyX' || c === 'Escape' || c === 'Backspace') { this.cancelar(); return true; }
    if (c === 'KeyE') { this.cambiarTruco(); return true; }
    if (this.menu?.modo === 'movs' && /^Digit[1-4]$/.test(c)) {
      const i = Number(c.slice(5)) - 1;
      if (this.menu.pide.movs[i]) { this.menu.cursor = i; this.aceptar(); }
      return true;
    }
    return false;
  }
}
