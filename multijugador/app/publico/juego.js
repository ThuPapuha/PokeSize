import { Ventanas, escribiendo } from './ventanas.js';
import { instalarMando, pantallaCompleta, completa } from './movil.js';
import { barraVentana, el } from './piezas.js';
import { temaDe, rescateActivo, persecucion, interior } from './mudanza.js';
// Quetzal Online: cliente del navegador.
// El mundo llena toda la ventana: se dibuja a pixeles del GBA y se escala a un múltiplo entero (S),
// así que una pantalla más grande muestra más mapa en vez de estirarlo (+ y - cambian S). Los nombres
// y el chat se dibujan encima a resolución completa para que se lean nítidos. Todo el texto se pinta
// en el canvas (nunca se mete HTML que venga del servidor).
import {
  DIRECCIONES, empujon, giroAlEntrar, CHAT_MAX, PERSONAJE_INICIAL, esIdPersonaje, rivalEsBruno, prepararMapa, sobrePuente, puedePisar, celda, esPuerta, esHierba, salvajesEn,
  warpEn, salidaHacia, cruce, casillaDeEnfrente, OPUESTA, limpiarNombre, limpiarTexto, pasoPosible, esAgua, esCascada, pideBici, conBici, biciTras, bucearEn, MOS,
} from './reglas.js';
import { dibujarCierres } from './cierres.js';
import { VistaAcertijo } from './acertijos.js';
import { Fuente } from './texto.js';
import { Marcos } from './marcos.js';
import { pantallasDe } from './dialogo.js';
import { PROPIO, CATEGORIAS, NUM_CUADROS, limpiarPropio, dibujarPropio, propioAlAzar, clavePropio } from './vestuario.js';
import { zonasDe, principal, recolorear, limpiarColores, claveColores, deHex, aHex, hsl, rgb, esColor } from './apariencia.js';
import { Sonido } from './sonido.js';
import { VentanaCombate } from './combate.js';
import { EditorEquipo, equipoGuardado } from './equipo.js';
import { MenusMMO } from './menus.js';
import { AmbienteIsla, fuegos } from './isla.js';
import { Espectaculo } from './coliseo.js';
import { Marcador } from './marcador.js';
import { HudEquipo } from './hud.js';
import { PantallaIniciales } from './iniciales.js';
import { PantallaEvolucion } from './evolucion.js';
import { esDelCasino, maquinaDe } from './casinoReglas.js';
import { atiendeConcurso, licuadoraEn, marcoEn } from './concursoReglas.js';
import { Muneco, munecosDe } from './base.js';
import { TilesAnimados } from './tilesAnimados.js';
import { dibujarMonticulos, indicarExcavar } from './monticulos.js';
import { EfectosCampo } from './efectos.js';
import { dibujarBraille, ANCHO_BRAILLE } from './braille.js';
import { Seguidor, HojasSeguidores, CUADROS as CUADROS_SEGUIDOR, QUIETO_MS, cuadroDe, columnaDe, distanciaPara } from './seguidores.js';
import { Clima, climaDe, CLIMAS } from './clima.js';
import { Cinematica } from './cinematica.js';
import { enOrden } from './enOrden.js';

const PROTOCOLO = 6;
const ANCHO = 240, ALTO = 160; // pantalla del GBA: la vista nunca es más chica
const ALTO_IDEAL = 272; // pixeles del juego que se ven de alto sin zoom (unas 17 casillas)
const CLAVE_ZOOM = 'quetzal-zoom';
const CLAVE_GUARDADO = 'quetzal-online'; // nombre, contraseña del servidor, personaje y pestaña (nunca la de la cuenta)
const CLAVE_CUENTA = 'quetzal-cuenta'; // { nombre, pase }: para volver a entrar sin escribir la contraseña
const PASE = /^[0-9a-f]{64}$/;
const CONTRASENA_MIN = 6, CONTRASENA_MAX = 64;
const ID_MAPA = /^\d{1,3}\.\d{1,3}$/;
// Puertas y salidas, en cuadros de 1/60 s (como el juego): cada cuadro de la puerta dura 4, el fundido 16
const CUADRO_PUERTA = 4, FUNDIDO = 16, ESPERA_VIAJE = 240;
const PASO_MS = 1000 / 60;
const COLORES = ['#7cf29a', '#7cc8ff', '#ffb86b', '#ff8fb1', '#d4a5ff', '#fff27a', '#6ff0e0', '#ff9b8a'];
const ESPERAS = [1, 2, 4, 8, 10]; // segundos entre reintentos

const $ = (id) => document.getElementById(id);
const colorDe = (id) => COLORES[(((id - 1) % COLORES.length) + COLORES.length) % COLORES.length];
function leerZoom() {
  try {
    const z = Number(localStorage.getItem(CLAVE_ZOOM));
    return Number.isInteger(z) ? Math.max(-16, Math.min(16, z)) : 0;
  } catch { return 0; }
}
const lienzo = $('lienzo');
const ctx = lienzo.getContext('2d');
const pantalla = document.createElement('canvas');
pantalla.width = ANCHO;
pantalla.height = ALTO;
const g = pantalla.getContext('2d');
const form = $('entrar'), entradaChat = $('chat');

const estado = {
  fase: 'inicio', // inicio | conectando | jugando | perdido
  info: null,
  mundo: null, // { mapa, abajo, arriba, puertas }
  mundos: new Map(), // los mapas ya cargados (para no volver a pedirlos al regresar)
  vecinos: new Map(), // gente de los mapas pegados al tuyo que todavía se están cargando: id -> [[número, x, y, dir]]
  viaje: null, // pasando por una puerta o salida (ver avanzarViaje)
  animPuertas: new Map(), // puertas abriéndose o cerrándose: "x,y" -> { x, y, fila, tam, seq, t, quedar }
  total: 0, // jugadores en todo el servidor
  atlas: null, // datos/personajes.png: una fila de 32 px por personaje
  personajes: new Map(), // id -> { fila, cuadros, numero, paleta, zonas }
  hallazgos: null, // { bolas: Set de las que ya recogiste, arboles: Map(árbol -> [baya, fase]) }; null de invitado
  imgBayas: null, // datos/interfaz/bayas.png
  hojaNpcs: null, // datos/npcs.png y sus sprites [{ y, w, h, n }]
  mo: {}, // las MO que puedes usar ahora (te lo dice el servidor): { corte, golpe, fuerza, surf, cascada, vuelo } y si llevas la bici
  region: null, // la que elegiste al entrar (al reconectar se vuelve a mandar sola)
  dialogo: null, // cuadro de texto abierto (hablando con un NPC o leyendo un cartel)
  colaDialogos: [], // lo que dice la historia (llega del servidor): se muestra cuando no viajas ni peleas
  opciones: null, // menú de opciones al final de un diálogo de la historia: { lista, i }
  escena: null, // la escena del despertar: [FAMILIA] sube a tu cuarto (ver avanzarEscena)
  colaCine: [], // cinemáticas de la ROM que faltan por ver (las manda el servidor): { m } o { cierra }, con su orden
  cine: null, // la que se está viendo: { c: Cinematica, npcs, ocultar: Set, fija, t, clima, camion } (ver avanzarCine)
  orden: 0, // para no mezclar los textos y las escenas que llegan
  visto: null, // un entrenador del camino te vio: ¡! y camina hacia ti (ver avanzarVisto)
  regreso: null, // dónde estaba ese entrenador (vuelve a su lugar al empezar la pelea)
  vuelta: null, // un personaje de la historia vino a hablarte: regresa a su lugar al terminar (ver avanzarVuelta)
  sorpresa: null, // salió un Pokémon salvaje en la hierba: ¡! sobre tu cabeza y luego la pelea (ver avanzarSorpresa)
  // lo que llegó desde que el servidor te mandó a otro mapa con la ventana de la pelea todavía abierta (al Centro
  // Pokémon si perdiste, o a donde te lleve la historia o la liga si ganaste): se hace al cerrarla
  trasPelea: null,
  historia: null, // { activa, cap, titulo, objetivo, medallas, total, ocultos: Set }
  ws: null,
  yo: null,
  otros: new Map(),
  mensajes: [],
  aviso: null,
  cartel: null,
  rechazado: false,
  intentos: 0,
  reintento: null,
  chatAbierto: false,
  S: 3, // pixeles de la pantalla por pixel del juego
  U: 3, // tamaño de los textos encima (nombres, chat, avisos)
  zoom: leerZoom(), // cuánto más cerca (+) o lejos (-) que lo normal
  marco: 0, // marco de ventana elegido (como en Opciones del juego): carteles, avisos y menús
  // vista: tamaño en pixeles del juego, dónde queda tu casilla y desfase para centrarla en el lienzo
  cam: { VW: ANCHO, VH: ALTO, x: 112, y: 72, ox: 0, oy: 0 },
  // con qué se entra (y se reconecta): modo invitado | entrar | crear | pase
  datos: { modo: 'invitado', nombre: '', clave: '', contrasena: '', pase: '', apariencia: { base: PERSONAJE_INICIAL, colores: {} }, cambiar: false },
  modo: 'crear', // pestaña elegida en el menú
  sesion: null, // { nombre, pase } de la cuenta guardada en este navegador
  tocado: false, // cambiaste el personaje en el menú (al entrar con cuenta se guarda en ella)
  delJuego: { base: PERSONAJE_INICIAL, colores: {} }, // lo último elegido en «Del juego»
  propio: limpiarPropio({}), // y en «Crea el tuyo»
};
const sonido = new Sonido();
const camion = new Image();
camion.src = '/datos/mudanza.png';
const isla = new AmbienteIsla();
// Ventana de combate (peleas propias y las que miras) y editor de equipo
const ventana = new VentanaCombate({
  // en la pelea te lanza la Poké Ball tu personaje si tiene dibujo grande (el chico, la chica, Potter, Des y Papuha); si no, el chico
  raiz: $('combate'), enviar, sonido, espalda: () => estado.yo?.personaje ?? 'chico',
  // el graphicsId de la ROM del sprite de un NPC (de ahí sale el dibujo de frente del entrenador que te reta)
  graficoNpc: (s) => estado.hojaNpcs?.sprites[s]?.g ?? null,
  // el personaje del jugador que te reta (lo ves de frente si tiene dibujo grande)
  personajeDe: (nombre) => [...estado.otros.values()].find((o) => o.nombre === nombre)?.personaje ?? null,
  especieDe: (id) => especieDePersonaje(id), // si es un personaje POKéMON, en la pelea se ve él
  alCerrar: () => {
    espectaculo.cerrarGradas(); // (las del torneo del Coliseo)
    if (estado.mundo) sonido.musica(temaDe(estado.mundo.mapa, estado.historia));
    // ahora sí: el viaje que esperaba (con su fundido) y lo que llegó después, en orden
    const cola = estado.trasPelea;
    estado.trasPelea = null;
    if (cola) (async () => { for (const m of cola) await recibir(m); })();
  },
});
const evolucion = new PantallaEvolucion({ raiz: $('evolucion'), enviar, sonido });
const editor = new EditorEquipo({ raiz: $('equipo'), enviar, alCambiar: () => hud.pintar() });
// Botones de abajo a la derecha: equipo, mochila, Pokédex, mapa, comercio, amigos y ajustes
const ventanas = new Ventanas($('pantalla'));
const objetivo = $('historia');
const pista = el('p', 'texto-objetivo');
const pistaAparte = el('p', 'texto-objetivo dato');
const avanceHistoria = el('p', 'avance-historia');
objetivo.append(barraVentana('Historia', null, 'Q'), avanceHistoria, pista, pistaAparte);
ventanas.registrar(objetivo, 'historia');
ventanas.registrar($('equipo'), 'equipo');
ventanas.registrar($('combate'), 'combate');
const menus = new MenusMMO({
  barra: $('menu-mmo'), zona: $('zona-mmo'), panel: $('panel-mmo'), solicitud: $('solicitud'), enviar, sonido,
  avisar: (t) => avisar(t),
  acciones: {
    mudo: () => sonido.mudo,
    alternarMudo: () => sonido.alternarMudo(),
    marco: () => estado.marco,
    cambiarMarco: (d) => cambiarMarco(d),
    zoom: (d) => cambiarZoom(d),
    zoomActual: () => estado.zoom,
    pantallaCompleta: () => pantallaCompleta(),
    completa,
    cambioAjustes: () => {},
    abrirEquipo: () => abrirEquipo(),
    bici: () => alternarBici(),
    salirAlInicio: () => volverAlInicio(),
    ventanas,
  },
  contexto: () => ({ mundo: estado.mundo, yo: estado.yo, otros: estado.otros }),
  equipo: () => editor.actual,
  caja: () => editor.caja,
  equipables: () => editor.equipables,
  historia: () => estado.historia,
  // las letras y los marcos del juego (se crean más abajo) y tu personaje de frente (para tu cabeza en el mapa)
  dibujo: {
    get fuente() { return fuente; },
    get marcos() { return marcos; },
    retrato: () => {
      const yo = estado.yo;
      if (!yo || !estado.atlas) return null;
      const [img, sy] = spriteDe(personajeValido(yo.personaje), yo.colores, yo.partes);
      return img ? { img, sy } : null;
    },
    retratoDe: (p) => retratoDe(p), // el de cualquiera (la llave y el salón del Coliseo)
  },
});
// La Isla Coliseo encima del juego: anuncios del torneo, la entrada de los finalistas, el campeón y las gradas
const marcador = new Marcador($('marcador')); // cómo vas en el SAFARI o en un concurso
const espectaculo = new Espectaculo({
  raiz: $('pantalla'), combate: $('combate'), retrato: (p) => retratoDe(p), nombreEspecie: (sp) => menus.nombreEspecie(sp), sonido, enviar,
});
// Tu equipo a la izquierda (icono, nivel y PS de cada uno); con clic se abre su ventana
const hud = new HudEquipo({ raiz: $('hud-equipo'), equipo: () => editor.actual, especies: () => menus.datos?.especies ?? null, alAbrir: (i) => abrirEquipo(i) });
const fuente = new Fuente(); // letras del juego para el cuadro de texto
const marcos = new Marcos(); // marcos de ventana del juego (datos/interfaz/marcos.png)
// La pantalla para elegir inicial de Quetzal: sale al final del texto del profesor (si el extractor la sacó)
const iniciales = new PantallaIniciales({
  fuente, marcos, marco: () => estado.marco, sonido,
  alElegir: (pagina, bola) => { sonido.efecto('seleccion'); enviar({ t: 'historia_seguir', pagina, bola }); },
});
const TINTA = [[98, 98, 98], [208, 208, 200]]; // texto gris con su sombra, como en las ventanas del juego
const personajeValido = (id) => (id === PROPIO || (esIdPersonaje(id) && estado.personajes.has(id)) ? id : PERSONAJE_INICIAL);
// La especie de un personaje que es un POKéMON (Snivy, Pancham, Scyther), o 0
const especieDePersonaje = (id) => estado.personajes.get(id)?.especie ?? 0;
const cuadrosDe = (id) => (id === PROPIO ? NUM_CUADROS : estado.personajes.get(id)?.cuadros ?? 9);
// copia limpia de una apariencia (de la ROM con colores por zona, o la propia por capas)
const aparienciaLimpia = (a) => (a?.base === PROPIO ? limpiarPropio(a) : { base: personajeValido(a?.base), colores: limpiarColores(a?.colores) });

// ---------------------------------------------------------------- personajes

class Personaje {
  constructor(d) {
    this.id = d.id;
    this.nombre = d.nombre;
    this.personaje = d.personaje;
    this.colores = d.colores && typeof d.colores === 'object' ? d.colores : {};
    this.partes = d.partes && typeof d.partes === 'object' ? d.partes : null; // personaje propio
    this.x = d.x; this.y = d.y; this.dir = d.dir;
    this.px = d.x * 16; this.py = d.y * 16;
    this.mov = null;
    this.pie = 0;
    this.cola = [];
    this.color = colorDe(d.id);
    this.espera = 0;
    this.enMarcha = false;
    this.elev = d.elev ?? 0;
    this.pelea = Number.isInteger(d.pelea) && d.pelea > 0 ? d.pelea : 0; // id de la pelea en la que está
    this.surf = d.surf === true; // va sobre el agua (SURF)
    this.bici = d.bici === true; // va en BICI
    this.brinco = 0; // pixeles de alto mientras salta un bordillo
    this.seguidor = null; // el POKéMON de su equipo que lo sigue (seguidores.js)
    this.ponerSeguidor(d.seguidor);
  }

  // s: { especie, shiny? } o null (lo que dice el servidor). Si ya lo seguía uno, el nuevo sigue donde estaba.
  ponerSeguidor(s) {
    const especie = Number.isInteger(s?.especie) && s.especie > 0 && s.especie < 4096 ? s.especie : 0;
    if (!especie) this.seguidor = null;
    else if (this.seguidor) Object.assign(this.seguidor, { especie, shiny: s.shiny === true });
    else this.seguidor = new Seguidor(this, especie, s.shiny === true);
  }

  // (x, y) pasa a ser la casilla de destino; (px, py) se desliza hacia ella. salto: un bordillo (dos casillas)
  // desliza: el suelo lo lleva (1: hielo, flechas, corrientes; 2: girando), sin mover los pies
  empezar(dx, dy, correr, salto = false, desliza = 0) {
    const n = salto ? 2 : 1;
    this.mov = { dx: dx * n, dy: dy * n, t: 0, total: salto ? 32 : desliza ? 8 : this.bici ? 5 : correr ? 8 : 16, correr: correr && !salto && !desliza && !this.bici, salto, quieto: desliza > 0, gira: desliza === 2 };
    this.x += dx * n; this.y += dy * n;
    this.pie ^= 1;
    alEmpezarPaso(this, this.x - dx * n, this.y - dy * n, dx, dy, salto);
    if (this.seguidor) {
      this.seguidor.seguir(this.x - dx * n, this.y - dy * n, this.mov.total);
      alPasoSeguidor(this.seguidor);
    }
  }

  avanzar(veces) {
    this.seguidor?.avanzar(veces);
    if (!this.mov) return false;
    const m = this.mov;
    m.t = Math.min(m.total, m.t + veces);
    const falta = 1 - m.t / m.total;
    this.px = (this.x - m.dx * falta) * 16;
    this.py = (this.y - m.dy * falta) * 16;
    this.brinco = m.salto ? Math.round(Math.sin(Math.PI * m.t / m.total) * 12) : 0;
    if (m.t < m.total) return false;
    this.mov = null;
    this.brinco = 0;
    if (m.salto) alAterrizar(this);
    return true;
  }

  colocar(x, y, dir, conSeguidor = false) {
    if (conSeguidor) this.seguidor?.trasladar(x - this.x, y - this.y);
    this.x = x; this.y = y; this.dir = dir;
    this.px = x * 16; this.py = y * 16;
    this.mov = null;
    this.brinco = 0;
    if (!conSeguidor) this.seguidor?.guardar();
  }

  // 0-8 caminar, 9-17 correr (solo los protagonistas): 0 abajo, 1 arriba, 2 lado; 3-4, 5-6, 7-8 pasos
  // hacia dónde se le ve: girando sobre las flechas de un gimnasio, a todos lados
  get mira() { return this.mov?.gira ? RELOJ[(RELOJ.indexOf(this.dir) + (this.mov.t >> 1)) % 4] : this.dir; }

  cuadro() {
    const base = this.mov?.correr && cuadrosDe(this.personaje) >= 18 ? 9 : 0;
    const quieto = [0, 0, 1, 2, 2][this.mira];
    if (!this.mov || this.mov.quieto || this.mov.t >= this.mov.total / 2) return base + quieto;
    return base + [0, 3, 5, 7, 7][this.dir] + this.pie;
  }
}

// Gente del mapa (NPCs). Los que pasean los mueve el servidor; los que miran a los lados giran solos aquí.
const MIRAR_CADA = [90, 240]; // cuadros entre un giro y otro
const RELOJ = [2, 4, 1, 3]; // arriba, derecha, abajo, izquierda
const DESCUBRIR = 28; // cuadros que tarda en caerse un disfraz
class Npc extends Personaje {
  constructor(n, i) {
    super({ id: -1 - i, nombre: '', personaje: '', x: n.x, y: n.y, dir: n.dir });
    this.i = i;
    this.n = n;
    if (n.actor === 'jefe-papu') {
      this.persona = true;
      this.personaje = 'papuha';
      this.nombre = 'Jefe Papu';
    }
    this.elev = n.e;
    this.giro = MIRAR_CADA[0] + Math.floor(Math.random() * MIRAR_CADA[1]);
    this.quietoHasta = 0; // hablando: no gira
    this.tapado = n.disfraz ? -1 : null; // disfrazado de árbol o de roca, o bajo la ceniza: -1 hasta que te ve o le hablas
  }

  cuadro() {
    if (estado.hojaNpcs?.sprites[this.n.s]?.n === 1) return 0;
    if (!this.n.trote || this.mov || estado.dialogo?.npc === this || estado.visto?.npc === this) return super.cuadro();
    const t = performance.now() * 0.06 / this.n.trote, quieto = [0, 0, 1, 2, 2][this.dir]; // camina o corre en su sitio
    return t % 1 >= 0.5 ? quieto : [0, 3, 5, 7, 7][this.dir] + Math.floor(t) % 2;
  }

  // El disfraz se cae (o sale de entre la ceniza)
  descubrir() {
    if (this.tapado !== -1) return;
    this.tapado = 0;
    if (this.n.disfraz === 'ceniza') efectos.poner('cenizaSalta', this.x, this.y);
  }

  tick(ahora) {
    // los entrenadores (n.ruta) giran en el servidor: hacia donde miran es hacia donde te ven
    if (this.n.mov !== 'mirar' || this.n.ruta || ahora < this.quietoHasta || --this.giro > 0) return;
    if (this.n.vueltas) { this.giro = 48; this.dir = RELOJ[(RELOJ.indexOf(this.dir) + this.n.vueltas + 4) % 4]; return; } // en redondo
    this.giro = MIRAR_CADA[0] + Math.floor(Math.random() * MIRAR_CADA[1]);
    this.dir = this.n.dirs[Math.floor(Math.random() * this.n.dirs.length)];
  }
}

// ---------------------------------------------------------------- carga

function cargarImagen(url) {
  return new Promise((ok, mal) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = () => mal(new Error(`no pude cargar ${url}`));
    i.src = url;
  });
}

// Un mapa con sus imágenes y su gente (se guarda: al volver, o al cruzar a una ruta, ya está)
// ---------------------------------------------------------------- efectos del campo (efectos.js)

const efectos = new EfectosCampo();
efectos.cargar();
const clima = new Clima();
// quien está en tu mapa (los efectos se ponen en casillas de tu mapa)
const enMiMapa = (p) => p === estado.yo || estado.mundo?.npcs.includes(p) || estado.escena?.npc === p || estado.cine?.npcs.includes(p)
  || [...estado.otros.values()].includes(p);
const enSuelo = (lista, mapa, x, y) => Array.isArray(lista) && x >= 0 && y >= 0 && x < mapa.ancho && y < mapa.alto
  && lista.includes(y * mapa.ancho + x);

// Un paso que empieza: la hierba alta se mueve al entrar, en la arena quedan huellas donde estabas y en un
// charco salpica (como DoGroundEffects_OnBeginStep del juego)
function alEmpezarPaso(p, x0, y0, dx, dy, salto) {
  if (!efectos.listo || !estado.mundo || !enMiMapa(p)) return;
  const { mapa, anim } = estado.mundo;
  const suelo = anim?.suelo;
  if (salto && p === estado.yo) sonido.efecto('salto');
  if (!salto && !p.surf && esHierba(mapa, p.x, p.y)) efectos.poner('hierba', p.x, p.y);
  if (suelo && !p.surf) {
    if (enSuelo(suelo.honda, mapa, x0, y0)) efectos.poner('huellasHondas', x0, y0, { dir: dy > 0 ? 1 : dy < 0 ? 2 : dx < 0 ? 3 : 4 });
    if (!salto && enSuelo(suelo.larga, mapa, p.x, p.y)) efectos.poner('hierbaLarga', p.x, p.y);
    if (!salto && enSuelo(suelo.ceniza, mapa, p.x, p.y)) efectos.poner('ceniza', p.x, p.y);
    if (enSuelo(suelo.arena, mapa, x0, y0)) efectos.poner('huellas', x0, y0, { dir: dy > 0 ? 1 : dy < 0 ? 2 : dx < 0 ? 3 : 4 });
    if (!salto && enSuelo(suelo.charcos, mapa, p.x, p.y)) efectos.poner('salpicar', p.x, p.y, { sigue: p });
  }
}

// El POKéMON que te sigue también mueve la hierba alta al pisarla
function alPasoSeguidor(s) {
  if (!efectos.listo || !estado.mundo || !s.mov || !s.visible || !enMiMapa(s.dueno)) return;
  if (!s.mov.salto && esHierba(estado.mundo.mapa, s.x, s.y)) efectos.poner('hierba', s.x, s.y);
}

// Cae de un bordillo: polvo (o la hierba que salta, si cae en ella)
function alAterrizar(p) {
  if (!efectos.listo || !estado.mundo || !enMiMapa(p)) return;
  efectos.poner(esHierba(estado.mundo.mapa, p.x, p.y) ? 'saltoHierba' : 'polvo', p.x, p.y);
}

const cargando = new Map();
// los mapas con casillas que se mueven (agua, flores...: datos/mapas/<id>-anim.*, ver tilesAnimados.js)
let animados = null;
const mapasAnimados = () => (animados ??= fetch('/datos/mapas/animados.json')
  .then((r) => (r.ok ? r.json() : [])).then((l) => new Set(Array.isArray(l) ? l : [])).catch(() => new Set()));
async function cargarAnimados(id) {
  if (!(await mapasAnimados()).has(id)) return null;
  try {
    const [datos, atlas] = await Promise.all([
      fetch(`/datos/mapas/${id}-anim.json`).then((r) => (r.ok ? r.json() : null)),
      cargarImagen(`/datos/mapas/${id}-anim.png`),
    ]);
    if (!datos) return null;
    const t = new TilesAnimados(datos, atlas);
    t.suelo = datos.suelo && typeof datos.suelo === 'object' ? datos.suelo : null;
    return t;
  } catch { return null; } // sin animaciones el mapa se ve igual, quieto
}
function obtenerMundo(id) {
  if (!ID_MAPA.test(id)) return Promise.reject(new Error('mapa inválido'));
  if (estado.mundos.has(id)) return Promise.resolve(estado.mundos.get(id));
  if (!cargando.has(id)) {
    cargando.set(id, (async () => {
      const r = await fetch(`/datos/mapas/${id}.json`);
      if (!r.ok) throw new Error('el servidor no tiene los datos del mapa (¿corriste el extractor?)');
      const mapa = prepararMapa(await r.json());
      mapa.warps = (Array.isArray(mapa.warps) ? mapa.warps : []).map(limpiarWarp);
      mapa.npcs = mapa.npcs.map(limpiarNpc);
      mapa.carteles = mapa.carteles.map(limpiarCartel).filter(Boolean);
      mapa.conexiones = mapa.conexiones.filter((c) => c && ID_MAPA.test(String(c.a)) && [1, 2, 3, 4].includes(c.dir));
      const conPuertas = mapa.warps.some((w) => w?.anim !== undefined);
      const [abajo, arribaQuieto, puertas, anim] = await Promise.all([
        cargarImagen(`/datos/mapas/${id}-abajo.png`),
        cargarImagen(`/datos/mapas/${id}-arriba.png`),
        conPuertas ? cargarImagen(`/datos/mapas/${id}-puertas.png`).catch(() => null) : null,
        cargarAnimados(id),
      ]);
      const arriba = anim?.conArriba ? anim.arribaSinAnimadas(arribaQuieto) : arribaQuieto;
      const mundo = { mapa, abajo, arriba, puertas, anim, npcs: mapa.npcs.map((n, i) => (n ? new Npc(n, i) : null)), cosas: cosasDe(mapa) };
      if (mapa.acertijo || mapa.giros || mapa.rocas) { // interruptores, puertas que giran, oscuridad, rocas... (acertijos.js)
        const [img, piezas, giros] = await Promise.all([
          mapa.acertijo?.piezas ? cargarImagen(`/datos/mapas/${id}-acertijo.png`) : null, cargarAnimados(`${id}-acertijo`),
          mapa.giros ? cargarImagen('/datos/interfaz/giros.png').catch(() => null) : null,
        ]);
        mundo.acertijo = new VistaAcertijo(mundo, img ? { img, anim: piezas } : null, giros);
      }
      estado.mundos.set(id, mundo);
      const sabido = estado.vecinos.get(id); // lo que el servidor ya dijo de su gente mientras se cargaba
      if (sabido) { estado.vecinos.delete(id); ponerNpcs(sabido, mundo); }
      return mundo;
    })().finally(() => cargando.delete(id)));
  }
  return cargando.get(id);
}

async function cargarMundo(id) {
  if (estado.mundo?.mapa.id === id) return;
  ponerMundo(await obtenerMundo(id));
}

// Pasa a ese mapa (ya cargado) y deja cargando sus vecinos, para cruzar a ellos sin esperar.
// conservar: al cruzar caminando a la ruta de al lado su gente ya se estaba viendo; se queda donde está.
function ponerMundo(mundo, conservar = false) {
  if (mundo.mapa.id === '91.0' && estado.mundo?.mapa.id !== '91.0') isla.entrar();
  estado.mundo = mundo;
  estado.animPuertas.clear();
  efectos.limpiar();
  if (estado.dialogo?.servidor && !estado.opciones) estado.colaDialogos.unshift(estado.dialogo.servidor); // se vuelve a mostrar allá
  estado.dialogo = null;
  estado.opciones = null;
  estado.escena = null;
  estado.cine = null;
  if (!conservar) for (const n of mundo.npcs) if (n) { n.colocar(n.n.x, n.n.y, n.n.dir); n.cola.length = 0; n.quitado = false; }
  if (estado.info?.rutas) for (const c of mundo.mapa.conexiones) obtenerMundo(c.a).catch(() => {});
  menus.cambioDeMapa(); // el panel de los Pokémon de la zona, si está abierto, enseña los de aquí
}

// Posiciones de los NPCs que manda el servidor: [[número, x, y, dir]] (de tu mapa, o de uno pegado al tuyo); con un
// 1 al final, un árbol o una roca que alguien quitó con una MO (no se ve ni estorba)
function ponerNpcs(lista, mundo = estado.mundo) {
  if (!Array.isArray(lista) || !mundo) return;
  for (const e of lista) {
    if (!Array.isArray(e)) continue;
    const [i, x, y, dir] = e;
    const n = Number.isInteger(i) ? mundo.npcs[i] : null;
    if (!n || !entero(x) || !entero(y) || !dirValida(dir)) continue;
    n.quitado = e[4] === 1;
    // ya está ahí o va llegando (se le veía desde el mapa de al lado): sigue su paso, sin brincar
    const fin = n.cola.filter((s) => !s.giro).pop() ?? n;
    if (fin.x === x && fin.y === y) {
      if (!n.mov && !n.cola.length && n.n.mov !== 'mirar') n.dir = dir;
      continue;
    }
    n.cola.length = 0;
    n.colocar(x, y, dir);
  }
}

// Por dónde todavía no puedes pasar en este mapa (la historia, otra región): se dice en la puerta, sin entrar
function ponerCierres(c) {
  const textos = (o) => new Map(Object.entries(o && typeof o === 'object' ? o : {}).slice(0, 256).map(([k, v]) => [k, limpiarTexto(v, 300)]).filter(([, v]) => v));
  estado.cierres = c && ID_MAPA.test(String(c.mapa)) ? { mapa: c.mapa, warps: textos(c.warps), bordes: textos(c.bordes) } : null;
}
// ¿Está cerrada esa salida (el número de un warp) o ese borde (el mapa de al lado)? Si sí, lo dice y no pasa nada más
function estaCerrado(yo, dir, clase, k) {
  const c = estado.cierres, texto = c?.mapa === estado.mundo.mapa.id ? c[clase].get(String(k)) : null;
  if (!texto) return false;
  yo.enMarcha = false;
  if (dir !== yo.dir) { yo.dir = dir; enviar({ t: 'paso', x: yo.x, y: yo.y, dir }); }
  sonido.efecto('choque');
  abrirDialogo([texto], null);
  return true;
}

// Los acertijos del mapa como están para ti (acertijos.js): al llegar, y cada vez que cambian
function ponerAcertijo(m, recienLlegado = false) {
  const mundo = estado.mundo, a = mundo?.acertijo;
  if (!a) return;
  const mio = m?.mapa === mundo.mapa.id ? m : null;
  a.poner(mio, recienLlegado);
  mundo.fuerza = mio?.fuerza === 1; // ya usaste FUERZA aquí: las rocas se empujan
  // las estatuas y la gente que moviste: están en otro lado solo para ti
  const lista = (Array.isArray(mio?.npcs) ? mio.npcs : []).filter((e) => Array.isArray(e) && mundo.npcs[e[0]] && entero(e[1]) && entero(e[2]) && dirValida(e[3]));
  for (const [i, x, y, dir, quitado, s] of lista) {
    if (entero(s, 0, 4095) && mundo.npcs[i].n.s !== s) mundo.npcs[i].n = { ...mundo.npcs[i].n, s }; // (tu rival en el FRENTE BATALLA)
    const n = mundo.npcs[i], fin = n.cola.filter((s) => !s.giro).pop() ?? n;
    n.quitado = quitado === 1;
    if (recienLlegado || Math.abs(fin.x - x) + Math.abs(fin.y - y) > 1) { n.cola.length = 0; n.colocar(x, y, dir); }
    else if (fin.x !== x || fin.y !== y) n.cola.push({ x, y, dir, correr: false }, { giro: true, dir });
  }
  const van = new Set(lista.map(([i]) => i));
  for (const i of a.movidos ?? []) if (!van.has(i)) { const n = mundo.npcs[i]; n.cola.length = 0; n.colocar(n.n.x, n.n.y, n.n.dir); n.quitado = false; }
  a.movidos = van;
  ponerBase(mundo, mio);
  if (mio && !recienLlegado && typeof mio.suena === 'string') {
    sonido.efecto(mio.suena);
    if (TIEMBLA[mio.suena]) estado.tiembla = performance.now() + TIEMBLA[mio.suena];
  }
}
// En una BASE SECRETA: los muñecos de las mesas, y su dueño se ve como su personaje
function ponerBase(mundo, m) {
  mundo.munecos = munecosDe(m?.munecos);
  const n = m?.dueno && typeof m.dueno === 'object' ? mundo.npcs[0] : null;
  if (n && esIdPersonaje(m.dueno.base)) Object.assign(n, { persona: true, personaje: m.dueno.base, colores: m.dueno.colores && typeof m.dueno.colores === 'object' ? m.dueno.colores : {}, partes: m.dueno.partes && typeof m.dueno.partes === 'object' ? m.dueno.partes : null });
}
const TIEMBLA = { derrumbe: 500, terremoto: 2200 }; // ms que se mueve la pantalla
const sacudidaSuelta = (ahora) => (ahora < (estado.tiembla ?? 0) ? [Math.floor(ahora / 66) % 2 ? 2 : -2, 0] : [0, 0]);

// Dónde anda la gente de los mapas pegados al tuyo (llega con 'bienvenida', 'viaje' y 'cruce'):
// { mapa: [[número, x, y, dir]] }. Si ese mapa todavía se está cargando, se guarda para cuando esté.
function ponerVecinos(v) {
  estado.vecinos.clear();
  if (!v || typeof v !== 'object' || Array.isArray(v)) return;
  for (const [id, lista] of Object.entries(v).slice(0, 8)) {
    if (!ID_MAPA.test(id) || !Array.isArray(lista)) continue;
    const mundo = estado.mundos.get(id);
    if (mundo) ponerNpcs(lista, mundo);
    else estado.vecinos.set(id, lista.slice(0, 256).filter(Array.isArray).map((e) => e.slice(0, 5)));
  }
}

// Los mapas pegados al tuyo que ya están cargados y dónde quedan (en pixeles, desde la esquina de tu mapa). Su
// gente también se dibuja y se mueve: así nadie aparece ni desaparece de golpe al cruzar de una zona a otra,
// solo cuando sale de la pantalla. La misma cuenta que cruce() en reglas.js.
function mundosVecinos() {
  const m = estado.mundo?.mapa, r = [];
  if (!m) return r;
  for (const c of m.conexiones) {
    const mundo = estado.mundos.get(c.a);
    if (!mundo || mundo === estado.mundo || !Number.isInteger(c.offset) || r.some((v) => v.mundo === mundo)) continue;
    const { ancho, alto } = mundo.mapa;
    const [x, y] = c.dir === 1 ? [c.offset, m.alto] : c.dir === 2 ? [c.offset, -alto] : c.dir === 3 ? [-ancho, c.offset] : [m.ancho, c.offset];
    r.push({ mundo, ox: x * 16, oy: y * 16 });
  }
  return r;
}

// Personajes de la historia que todavía no te tocan (o que ya se fueron) y obstáculos quitados con una MO: ni se ven
// ni estorban
// (los que se van de la historia se siguen viendo mientras caminan, pero ya no estorban)
const oculto = (n) => n?.quitado === true || (estado.cine?.ocultar.has(n?.i) && estado.mundo?.npcs[n.i] === n) || Boolean(n?.n?.actor && estado.historia?.ocultos.has(n.n.actor) && !n.saliendo);
// Las Poké Balls del suelo que te faltan y los árboles de bayas (servidor/hallazgos.mjs): cada quien ve lo suyo
class Cosa {
  constructor(x, y, { clave = null, arbol = 0 }) { Object.assign(this, { x, y, px: x * 16, py: y * 16, clave, arbol }); }

  get visible() { return estado.hallazgos !== null && (this.arbol > 0 || !estado.hallazgos.bolas.has(this.clave)); }

  dibujar(cx, cy, ahora) {
    const x = Math.round(this.px) - cx, y = Math.round(this.py) - cy;
    if (this.arbol) { // en el suelo vacío no hay nada que pintar: la tierra es del mapa
      const [baya, fase] = estado.hallazgos.arboles.get(this.arbol) ?? [0, 0];
      if (!baya || !fase || !estado.imgBayas) return;
      const f = fase === 1 ? 0 : fase * 2 - 3 + Math.floor(ahora / 530) % 2;
      g.drawImage(estado.imgBayas, f * 16, (baya - 1) * 32, 16, 32, x, y - 16, 16, 32);
      return;
    }
    const hoja = estado.hojaNpcs, sp = hoja?.sprites.find((s) => s.g === 59); // OBJ_EVENT_GFX_ITEM_BALL
    if (sp) g.drawImage(hoja.img, 0, sp.y, sp.w, sp.h, x + 8 - sp.w / 2, y + 16 - sp.h, sp.w, sp.h);
  }
}
const casillas = (l) => (Array.isArray(l) ? l.filter((c) => Array.isArray(c) && c.slice(0, 3).every(Number.isInteger)).slice(0, 64) : []);
const cosasDe = (mapa) => [...casillas(mapa.bolas).map(([i, x, y]) => new Cosa(x, y, { clave: `${mapa.id}#${i}` })),
  ...casillas(mapa.arboles).map(([a, x, y]) => new Cosa(x, y, { arbol: a }))];
const cosaEn = (mundo, x, y) => mundo.cosas.some((c) => c.x === x && c.y === y && c.visible);
function ponerHallazgos(m) {
  if (!m || typeof m !== 'object') { estado.hallazgos = null; return; }
  estado.hallazgos = {
    bolas: new Set((Array.isArray(m.bolas) ? m.bolas : []).filter((k) => typeof k === 'string').slice(0, 2000)),
    arboles: new Map(Object.entries(m.arboles ?? {}).slice(0, 300).filter(([, v]) => Array.isArray(v) && v.every(Number.isInteger)).map(([a, v]) => [Number(a), v])),
  };
  if (!estado.imgBayas) cargarImagen('/datos/interfaz/bayas.png').then((i) => { estado.imgBayas = i; }).catch(() => {});
}
// ¿Hay un NPC (o una Poké Ball, o un árbol de bayas) en (x, y) de ese mundo?
const npcEn = (mundo, x, y) => cosaEn(mundo, x, y) || mundo.npcs.some((n) => n && n.x === x && n.y === y && !oculto(n) && !n.saliendo);

// Un NPC tal como lo usa el navegador: { x, y, e, s, mov, dir, dirs, textos } (los datos se revisan igual)
function limpiarNpc(n) {
  if (!n || !Number.isInteger(n.x) || !Number.isInteger(n.y) || !Number.isInteger(n.s) || n.s < 0) return null;
  const dirs = Array.isArray(n.dirs) ? n.dirs.filter(dirValida) : [];
  return {
    i: Number.isInteger(n.i) ? n.i : 0, // su número en la ROM (los del CASINO se reconocen así)
    x: n.x, y: n.y, e: Number.isInteger(n.e) ? n.e & 15 : 0, s: n.s,
    mov: ['quieto', 'mirar', 'pasear'].includes(n.mov) ? n.mov : 'quieto', dir: dirValida(n.dir) ? n.dir : 1,
    dirs: dirs.length ? dirs : [1, 2, 3, 4], textos: limpiarTextos(n.textos),
    rival: n.rival === true, actor: typeof n.actor === 'string' && /^[a-z0-9-]{1,48}$/.test(n.actor) ? n.actor : null, // de la historia
    ruta: typeof n.ruta === 'string' && n.ruta ? n.ruta : null, // entrenador: gira en el servidor, no aquí
    mo: ['corte', 'golpe', 'fuerza'].includes(n.mo) ? n.mo : null, // árbol o roca: se quita con su MO (el servidor)
    transporte: Boolean(n.transporte && typeof n.transporte === 'object'), // barquero, teleférico, guardia: el servidor
    coliseo: ['recepcion', 'arbitro', 'barco'].includes(n.coliseo) ? n.coliseo : null, // los de la Isla Coliseo: el servidor
    clave: typeof n.clave === 'string' && /^[\w-]{1,64}$/.test(n.clave) ? n.clave : null, // del proyecto (para su marca)
    animacion: ['salto','dormir','flotar','temblar','destello','volar','marcha','quieto'].includes(n.animacion) ? n.animacion : null,
    grito: n.grito === 1, // un Pokémon que grita al hablarle
    shiny: n.shiny === true,
    pk: Number.isInteger(n.pk) && n.pk > 0 && n.pk < 4096 ? n.pk : null, // un Pokémon de la historia: con su icono
    cadena: n.cadena === true, // encadenado (un legendario con GRILLETE)
    vueltas: n.vueltas === 1 || n.vueltas === -1 ? n.vueltas : 0, trote: [4, 8, 16, 32].includes(n.trote) ? n.trote : 0,
    disfraz: ['arbol', 'monte', 'ceniza'].includes(n.disfraz) ? n.disfraz : null,
    da: n.da === 1 || Number.isInteger(n.regalo), // te regala algo: lo que dice lo decide el servidor
    invisible: n.invisible === true, // está ahí pero no se ve (una carta en la mesa, un KECLEON escondido)
  };
}
function limpiarCartel(c) {
  if (!c || !Number.isInteger(c.x) || !Number.isInteger(c.y)) return null;
  return { x: c.x, y: c.y, e: Number.isInteger(c.e) ? c.e & 15 : 0, dir: dirValida(c.dir) ? c.dir : 0, textos: limpiarTextos(c.textos) };
}
// Los textos del juego traen saltos (salto de línea, sigue abajo y página nueva, ver pantallasDe); se guardan así y
// se limpia cada línea al mostrarlos
const limpiarTextos = (l) => (Array.isArray(l) ? l.filter((t) => typeof t === 'string').slice(0, 8).map((t) => t.slice(0, 800)) : []);

// Un warp del mapa tal como lo usa el navegador (los datos vienen del extractor, pero igual se revisan)
function limpiarWarp(w) {
  if (!w || !Number.isInteger(w.x) || !Number.isInteger(w.y)) return null;
  const r = { x: w.x, y: w.y, e: Number.isInteger(w.e) ? w.e : 0 };
  if (['puerta', 'flecha', 'pisar'].includes(w.tipo)) r.tipo = w.tipo;
  if (dirValida(w.dir)) r.dir = w.dir;
  if (w.sale === true) r.sale = true;
  if (Number.isInteger(w.anim) && w.anim >= 0 && w.anim < 64) { r.anim = w.anim; r.tam = w.tam === 2 ? 2 : 1; }
  r.son = w.son === 'puertaCorrediza' ? 'puertaCorrediza' : 'puerta';
  return r;
}

// Lista de personajes (datos/indice.json) y su atlas; arma la rejilla del selector.
async function cargarPersonajes(indice) {
  const lista = Array.isArray(indice.personajes) ? indice.personajes : [];
  let numero = 0;
  lista.forEach((p, fila) => {
    if (!p || !esIdPersonaje(p.id) || !Number.isInteger(p.cuadros) || p.cuadros < 9) return;
    const paleta = Array.isArray(p.paleta) && p.paleta.length === 16 && p.paleta.every(esColor) ? p.paleta.map(deHex) : null;
    const nombre = typeof p.nombre === 'string' && /^[\p{L}\p{N} ()'.-]{1,30}$/u.test(p.nombre) ? p.nombre : null;
    const especie = Number.isInteger(p.especie) && p.especie > 0 && p.especie < 4096 ? p.especie : 0;
    estado.personajes.set(p.id, { fila, cuadros: p.cuadros, numero: ++numero, paleta, zonas: paleta ? zonasDe(paleta) : [], nombre, especie });
  });
  if (!estado.personajes.has(PERSONAJE_INICIAL)) throw new Error('faltan los personajes: vuelve a correr el extractor');
  estado.atlas = await cargarImagen('/datos/personajes.png');
  // los personajes POKéMON se dibujan con su hoja de seguidor (en el atlas va lo que cabe en 16x32, para los retratos)
  const pokemon = [...estado.personajes.values()].filter((p) => p.especie);
  await hojasSeguidores.precargar(pokemon.map((p) => p.especie));
  for (const p of pokemon) cargarImagen(`/datos/pokemon/${p.especie}.png`).then((img) => { p.foto = img; }).catch(() => {});

  // en la rejilla van primero los protagonistas (Potter, Des y Papuha) y los POKéMON, luego los que tienen nombre (Red, Leaf...) y luego el resto
  const rejilla = $('rejilla');
  rejilla.replaceChildren();
  const orden = (id, p) => (p.especie || ['chico', 'chica', 'papu', 'des', 'papuha'].includes(id) ? 0 : p.nombre ? 1 : 2);
  for (const [id, p] of [...estado.personajes].sort(([a, pa], [b, pb]) => orden(a, pa) - orden(b, pb) || pa.fila - pb.fila)) {
    const etiqueta = document.createElement('label');
    etiqueta.className = 'celda';
    etiqueta.title = nombrePersonaje(id);
    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = 'personaje';
    radio.value = id;
    radio.setAttribute('aria-label', nombrePersonaje(id));
    const lienzoCelda = document.createElement('canvas');
    lienzoCelda.height = 32;
    if (!dibujarPokemon(lienzoCelda, p.especie, 1, 0)) {
      lienzoCelda.width = 16;
      lienzoCelda.getContext('2d').drawImage(estado.atlas, 0, p.fila * 32, 16, 32, 0, 0, 16, 32);
    }
    etiqueta.append(radio, lienzoCelda);
    rejilla.append(etiqueta);
  }
  filtrarPersonajes();
  const a = estado.datos.apariencia;
  if (a.base === PROPIO) {
    elegirPersonaje(personajeValido(estado.delJuego.base), false, estado.delJuego.colores);
    elegirPropio(a, false);
  } else elegirPersonaje(personajeValido(a.base), false, a.base === personajeValido(a.base) ? a.colores : {});
}

// Un personaje POKéMON en un lienzo suelto (la rejilla y la vista): 24x32, que es lo que ocupan. false si no lo es (o si no
// llegó su hoja)
const ANCHO_POKEMON = 24;
function dibujarPokemon(lienzo, especie, dir, pie) {
  const img = especie ? hojasSeguidores.imagen(especie) : null;
  lienzo.classList.toggle('ancha', Boolean(img));
  if (!img) return false;
  if (lienzo.width !== ANCHO_POKEMON) lienzo.width = ANCHO_POKEMON;
  const c = lienzo.getContext('2d');
  c.clearRect(0, 0, ANCHO_POKEMON, 32);
  dibujarCuadroSeguidor(img, cuadroDe(dir, pie), Math.floor((ANCHO_POKEMON - img.width / CUADROS_SEGUIDOR) / 2), 32 - img.height, c);
  return true;
}

// Sprites con los colores elegidos: la fila del personaje en el atlas con su paleta cambiada. Se guardan hechos
// (los últimos 80) para no repintarlos en cada cuadro.
const hojas = new Map(); // "id|colores" -> canvas (en memoria normal: ver tintada en texto.js)
const filasOriginales = new Map(); // id -> ImageData de su fila en el atlas
function hojaDe(id, colores) {
  const p = estado.personajes.get(id);
  const clave = colores ? claveColores(colores) : '';
  if (!p?.paleta || !estado.atlas || !clave) return null;
  const k = `${id}|${clave}`;
  let hoja = hojas.get(k);
  if (hoja) return hoja;
  let datos = filasOriginales.get(id);
  if (!datos) {
    const c = document.createElement('canvas');
    c.width = p.cuadros * 16; c.height = 32;
    const cc = c.getContext('2d', { willReadFrequently: true });
    cc.drawImage(estado.atlas, 0, p.fila * 32, c.width, 32, 0, 0, c.width, 32);
    datos = cc.getImageData(0, 0, c.width, 32);
    filasOriginales.set(id, datos);
  }
  // cada color de la paleta que cambia -> su nuevo color (el 0 es transparente)
  const nueva = recolorear(p.paleta, p.zonas, colores);
  const cambio = new Map();
  p.paleta.forEach(([r, v, a], i) => {
    if (i && nueva[i].some((x, k2) => x !== p.paleta[i][k2]) && !cambio.has((r << 16) | (v << 8) | a)) cambio.set((r << 16) | (v << 8) | a, nueva[i]);
  });
  const px = new ImageData(new Uint8ClampedArray(datos.data), datos.width, datos.height);
  const d = px.data;
  for (let o = 0; o < d.length; o += 4) {
    if (!d[o + 3]) continue;
    const c = cambio.get((d[o] << 16) | (d[o + 1] << 8) | d[o + 2]);
    if (c) { d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; }
  }
  hoja = document.createElement('canvas');
  hoja.width = datos.width; hoja.height = 32;
  hoja.getContext('2d', { willReadFrequently: true }).putImageData(px, 0, 0);
  hojas.set(k, hoja);
  if (hojas.size > 80) hojas.delete(hojas.keys().next().value);
  return hoja;
}

// Hoja del personaje propio (18 cuadros dibujados por vestuario.js), guardada junto con las demás
function hojaPropia(a) {
  const limpio = limpiarPropio(a);
  const k = `${PROPIO}|${clavePropio(limpio)}`;
  let hoja = hojas.get(k);
  if (hoja) return hoja;
  const { ancho, alto, px } = dibujarPropio(limpio);
  hoja = document.createElement('canvas');
  hoja.width = ancho; hoja.height = alto;
  hoja.getContext('2d', { willReadFrequently: true }).putImageData(new ImageData(px, ancho, alto), 0, 0);
  hojas.set(k, hoja);
  if (hojas.size > 80) hojas.delete(hojas.keys().next().value);
  return hoja;
}

// { img, sy } para dibujar a alguien que manda el servidor (la llave del Coliseo, sus gradas, el campeón); todo revisado
function retratoDe(p) {
  if (!p || !estado.atlas) return null;
  const personaje = personajeValido(p.personaje);
  const a = personaje === PROPIO ? limpiarPropio({ partes: p.partes, colores: p.colores }) : { colores: personaje === p.personaje ? limpiarColores(p.colores) : {}, partes: null };
  const [img, sy] = spriteDe(personaje, a.colores, a.partes);
  const atlas = ventana.rivales, frente = estado.personajes.get(personaje)?.foto;
  const i = atlas?.info.porPersonaje?.[personaje];
  const foto = frente ? { img: frente, x: 0, y: 0, pokemon: true } : Number.isInteger(i) && i >= 0 && i < atlas.info.cuantos && !Object.keys(a.colores).length
    ? { img: atlas.img, x: (i % atlas.info.porFila) * 64, y: Math.floor(i / atlas.info.porFila) * 64 } : null;
  return img ? { img, sy, foto } : null;
}

// [imagen, y de la fila] para dibujar a alguien
function spriteDe(id, colores, partes) {
  if (id === PROPIO) return [hojaPropia({ partes, colores }), 0];
  const p = estado.personajes.get(id) || estado.personajes.get(PERSONAJE_INICIAL);
  const hoja = hojaDe(id, colores);
  return hoja ? [hoja, 0] : [estado.atlas, p.fila * 32];
}

// Sprites de los NPCs: datos/npcs.png con una fila por sprite ({ y, w, h, n } en indice.json)
async function cargarHojaNpcs(indice) {
  const lista = Array.isArray(indice.npcs) ? indice.npcs : [];
  const tam = (v) => Number.isInteger(v) && v >= 16 && v <= 128 && v % 8 === 0; // (los barcos son los más grandes)
  const sprites = lista.map((s) => (s && Number.isInteger(s.y) && s.y >= 0 && tam(s.w) && tam(s.h) && Number.isInteger(s.n) && s.n >= 1 && s.n <= 9
    ? { y: s.y, w: s.w, h: s.h, n: s.n, g: Number.isInteger(s.g) ? s.g : null } : null));
  if (!sprites.length) return;
  try { estado.hojaNpcs = { img: await cargarImagen('/datos/npcs.png'), sprites }; } catch { /* sin NPCs */ }
}


function nombrePersonaje(id) {
  if (id === 'chico') return 'Chico';
  if (id === 'chica') return 'Chica';
  const p = estado.personajes.get(id);
  return p?.nombre || `Personaje ${p?.numero ?? '?'}`;
}

function elegirPersonaje(id, conSonido = true, colores = {}) {
  const radio = [...$('rejilla').querySelectorAll('input')].find((r) => r.value === id);
  if (!radio) return;
  radio.checked = true;
  estado.datos.apariencia = { base: id, colores: limpiarColores(colores) };
  estado.delJuego = estado.datos.apariencia;
  estado.vista = { desde: performance.now() };
  const p = estado.personajes.get(id);
  $('nombre-personaje').textContent = p.cuadros >= 18 ? `${nombrePersonaje(id)} (corre)` : nombrePersonaje(id);
  armarZonas();
  ponerTipo('juego');
  if (conSonido) { sonido.activar(); sonido.efecto('seleccion'); }
}

// Personaje propio por capas: pelo, ropa y accesorios con su color
function elegirPropio(a, conSonido = true) {
  estado.propio = limpiarPropio(a);
  estado.datos.apariencia = estado.propio;
  estado.vista = { desde: performance.now() };
  $('nombre-personaje').textContent = 'Tu diseño (corre)';
  armarCreador();
  ponerTipo('propio');
  if (conSonido) { sonido.activar(); sonido.efecto('seleccion'); }
}

// Pestaña «Del juego» o «Crea el tuyo»
function ponerTipo(tipo) {
  for (const b of $('tipo-personaje').querySelectorAll('button')) b.setAttribute('aria-selected', String(b.dataset.tipo === tipo));
  $('panel-juego').hidden = tipo !== 'juego';
  $('creador').hidden = tipo !== 'propio';
}

$('tipo-personaje').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-tipo]');
  if (!b || b.getAttribute('aria-selected') === 'true') return;
  estado.tocado = true;
  if (b.dataset.tipo === 'propio') elegirPropio(estado.propio);
  else elegirPersonaje(personajeValido(estado.delJuego.base), true, estado.delJuego.colores);
});

// Una fila por parte: nombre, ◀ opción ▶ (si tiene) y su color
function armarCreador() {
  const a = estado.propio;
  const caja = $('partes');
  caja.replaceChildren();
  for (const cat of CATEGORIAS) {
    const fila = document.createElement('div');
    fila.className = 'parte';
    const nombre = document.createElement('span');
    nombre.className = 'parte-nombre';
    nombre.textContent = cat.nombre;
    fila.append(nombre);
    if (cat.opciones) {
      const boton = (texto, paso) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'secundario';
        b.textContent = texto;
        b.dataset.cat = cat.id;
        b.dataset.paso = String(paso);
        b.setAttribute('aria-label', `${cat.nombre}: ${paso < 0 ? 'anterior' : 'siguiente'}`);
        return b;
      };
      const valor = document.createElement('output');
      valor.id = `parte-${cat.id}`;
      valor.textContent = cat.opciones[a.partes[cat.id]];
      fila.append(boton('◀', -1), valor, boton('▶', 1));
    } else {
      const nada = document.createElement('span');
      nada.className = 'solo-color';
      fila.append(nada);
    }
    const color = document.createElement('input');
    color.type = 'color';
    color.dataset.cat = cat.id;
    color.value = a.colores[cat.id];
    color.setAttribute('aria-label', `Color: ${cat.nombre}`);
    fila.append(color);
    caja.append(fila);
  }
}

$('partes').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-paso]');
  const cat = b && CATEGORIAS.find((c) => c.id === b.dataset.cat);
  if (!cat?.opciones) return;
  const n = cat.opciones.length;
  const v = (estado.propio.partes[cat.id] + Number(b.dataset.paso) + n) % n;
  estado.propio.partes[cat.id] = v;
  $(`parte-${cat.id}`).textContent = cat.opciones[v];
  estado.tocado = true;
  sonido.activar();
  sonido.efecto('seleccion');
});

$('partes').addEventListener('input', (e) => {
  const cat = CATEGORIAS.find((c) => c.id === e.target.dataset?.cat);
  const v = String(e.target.value).toLowerCase();
  if (!cat || !esColor(v)) return;
  estado.propio.colores[cat.id] = v;
  estado.tocado = true;
});

$('creador-azar').addEventListener('click', () => {
  estado.tocado = true;
  elegirPropio(propioAlAzar());
});

// La piel es la zona de los colores 1-4 cuando su color es de piel
function esPiel(p, zona) {
  const [h, sat] = hsl(p.paleta[principal(p.paleta, zona)]);
  return zona[0] === 1 && h >= 5 && h <= 45 && sat >= 0.2;
}

// Un selector de color por cada parte del personaje elegido
function armarZonas() {
  const { base, colores } = estado.datos.apariencia;
  const p = estado.personajes.get(base);
  const caja = $('zonas');
  caja.replaceChildren();
  if (!p?.paleta) return;
  const nombres = base === 'des' ? ['Piel', 'Ropa y pelo', 'Cinturón', 'Mejillas', 'Ojos del gorro', 'Gorro']
    : base === 'papuha' ? ['Piel', 'Pelo y pantalón', 'Camiseta', 'Mochila', 'Correas'] : [];
  const hayPiel = p.zonas.length > 0 && esPiel(p, p.zonas[0]);
  p.zonas.forEach((zona, z) => {
    const etiqueta = document.createElement('label');
    const entrada = document.createElement('input');
    entrada.type = 'color';
    entrada.dataset.zona = String(z);
    entrada.value = colores[String(z)] ?? aHex(p.paleta[principal(p.paleta, zona)]);
    const nombre = nombres[z] ?? (hayPiel && z === 0 ? 'Piel' : `Parte ${hayPiel ? z : z + 1}`);
    entrada.setAttribute('aria-label', `Color: ${nombre}`);
    etiqueta.append(entrada, document.createTextNode(nombre));
    caja.append(etiqueta);
  });
}

const textoDeBusqueda = (s) => s.trim().toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
const buscarPersonaje = $('buscar-personaje');

function filtrarPersonajes() {
  const consulta = textoDeBusqueda(buscarPersonaje.value);
  const numero = /^#?([0-9]+)$/.exec(consulta);
  const rejilla = $('rejilla');
  let visibles = 0;
  for (const celda of rejilla.children) {
    const id = celda.querySelector('input').value;
    celda.hidden = numero ? estado.personajes.get(id).numero !== Number(numero[1]) : !textoDeBusqueda(celda.title).includes(consulta);
    if (!celda.hidden) visibles++;
  }
  $('total-personajes').textContent = visibles + ' / ' + rejilla.childElementCount;
  $('sin-personajes').hidden = visibles !== 0;
  rejilla.scrollTop = 0;
}

buscarPersonaje.addEventListener('input', filtrarPersonajes);
buscarPersonaje.addEventListener('keydown', (e) => {
  if (e.isComposing) return;
  if (e.key === 'Escape') {
    e.preventDefault();
    buscarPersonaje.value = '';
    filtrarPersonajes();
  } else if (e.key === 'Enter' || e.key === 'ArrowDown') {
    e.preventDefault(); // Buscar en el formulario de entrada nunca debe conectar al jugador.
    const radio = $('rejilla').querySelector('.celda:not([hidden]) input');
    if (e.key === 'Enter' && buscarPersonaje.value.trim()) radio?.click();
    radio?.focus();
  }
});

$('rejilla').addEventListener('change', (e) => {
  if (e.target.name !== 'personaje') return;
  estado.tocado = true;
  elegirPersonaje(personajeValido(e.target.value));
});

$('zonas').addEventListener('input', (e) => {
  const z = e.target.dataset?.zona;
  const v = String(e.target.value).toLowerCase();
  if (z === undefined || !esColor(v)) return;
  estado.datos.apariencia.colores[z] = v;
  estado.tocado = true;
});

$('azar').addEventListener('click', () => {
  if (estado.datos.apariencia.base === PROPIO) { estado.tocado = true; elegirPropio(propioAlAzar()); return; }
  const ids = [...$('rejilla').querySelectorAll('.celda:not([hidden]) input')].map((radio) => radio.value);
  if (!ids.length) return;
  estado.tocado = true;
  elegirPersonaje(ids[Math.floor(Math.random() * ids.length)]);
  $('rejilla').querySelector('input:checked')?.closest('label').scrollIntoView({ block: 'nearest' });
});

const PIELES = ['#ffd6b5', '#f2c08c', '#d99a6c', '#b0784e', '#7d5236'];
$('colores-azar').addEventListener('click', () => {
  const p = estado.personajes.get(estado.datos.apariencia.base);
  if (!p?.paleta) return;
  const colores = {};
  p.zonas.forEach((zona, z) => {
    const l = hsl(p.paleta[principal(p.paleta, zona)])[2];
    colores[String(z)] = esPiel(p, zona)
      ? PIELES[Math.floor(Math.random() * PIELES.length)]
      : aHex(rgb([Math.random() * 360, 0.45 + Math.random() * 0.45, Math.max(0.25, Math.min(0.7, l))]));
  });
  estado.tocado = true;
  elegirPersonaje(estado.datos.apariencia.base, true, colores);
});

$('colores-originales').addEventListener('click', () => {
  estado.tocado = true;
  elegirPersonaje(estado.datos.apariencia.base, true, {});
});

// Vista grande del personaje elegido: camina mirando hacia abajo, izquierda, arriba y derecha
// (los protagonistas también corren).
function dibujarVista(ahora) {
  const { base, colores, partes } = estado.datos.apariencia;
  if (!estado.atlas || (base !== PROPIO && !estado.personajes.has(base))) return;
  const [img, sy] = spriteDe(base, colores, partes);
  const t = ahora - (estado.vista?.desde ?? 0);
  const vuelta = Math.floor(t / 6400);
  const dir = [1, 3, 2, 4][Math.floor(t / 1600) % 4];
  const corre = cuadrosDe(base) >= 18 && vuelta % 2 === 1;
  const paso = Math.floor(t / (corre ? 110 : 180)) % 4; // pie, quieto, otro pie, quieto
  const quieto = [0, 0, 1, 2, 2][dir];
  const f = (corre ? 9 : 0) + (paso % 2 ? quieto : [0, 3, 5, 7, 7][dir] + (paso >> 1));
  const lienzoVista = $('vista');
  if (dibujarPokemon(lienzoVista, especieDePersonaje(base), dir, (paso >> 1) ^ (paso & 1))) return;
  if (lienzoVista.width !== 16) lienzoVista.width = 16;
  const c = lienzoVista.getContext('2d');
  c.clearRect(0, 0, 16, 32);
  c.save();
  if (dir === 4) { c.scale(-1, 1); c.translate(-16, 0); }
  c.drawImage(img, f * 16, sy, 16, 32, 0, 0, 16, 32);
  c.restore();
}

// ---------------------------------------------------------------- formulario

function mostrarFormulario(error = '') {
  $('regiones').hidden = true;
  form.hidden = false;
  menus.mostrar(false);
  objetivo.hidden = true;
  if (editor.abierto) editor.cerrar();
  hud.mostrar(false);
  $('boton').disabled = false;
  $('error').textContent = error;
  estado.datos.contrasena = '';
  cerrarChat();
  sonido.parar();
}

// De vuelta al menú donde se elige el personaje. El servidor guarda dónde estás al cerrarse la conexión; al entrar otra
// vez sigues ahí. En plena pelea no: salirse la perdería.
function volverAlInicio() {
  if (ventana.abierta && ventana.rol === 'jugador') { avisar('Termina la pelea antes de salir.'); return; }
  const ws = estado.ws;
  estado.ws = null; // así onclose no intenta reconectar
  clearTimeout(estado.reintento);
  ws?.close();
  if (ventana.abierta) ventana.cerrar();
  iniciales.cerrar();
  evolucion.vaciar();
  Object.assign(estado, {
    fase: 'inicio', yo: null, viaje: null, dialogo: null, opciones: null, colaDialogos: [], colaCine: [], cine: null,
    escena: null, sorpresa: null, visto: null, trasPelea: null, aviso: null,
  });
  estado.otros.clear();
  cerrarReto();
  teclas.clear();
  mostrarFormulario();
  ponerModo(estado.sesion ? 'pase' : estado.modo);
}

// La primera vez que entras (o de invitado, cada vez): un botón por región. Al elegir, el servidor te pone en su inicio.
function mostrarRegiones(lista, aviso) {
  form.hidden = true;
  const caja = $('lista-regiones');
  caja.replaceChildren(...lista.map((r) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'boton primario';
    b.textContent = limpiarTexto(String(r.nombre ?? r.id), 30) || r.id;
    b.addEventListener('click', () => {
      estado.region = r.id;
      for (const o of caja.querySelectorAll('button')) o.disabled = true;
      enviar({ t: 'region', region: r.id });
    });
    return b;
  }));
  // lo que avisa el servidor (o, si no manda nada, lo de siempre)
  $('aviso-region').textContent = aviso || 'Elige la región de tu aventura. No podrás salir de ella hasta ganar su LIGA.';
  $('regiones').hidden = false;
  caja.querySelector('button')?.focus();
}

const TEXTOS_MODO = {
  actualizar: ['Guardar cambios', 'Escribe tu usuario y contraseña actuales. Cambia uno o ambos datos. Al guardar se cerrarán las sesiones anteriores.'],
  entrar: ['Entrar', 'Entra con tu cuenta. Si cambias tu personaje aquí, se guarda en ella.'],
  crear: ['Crear cuenta y entrar', 'Tu nombre queda reservado y tu personaje se guarda en la cuenta.'],
  invitado: ['Entrar como invitado', 'Sin cuenta: tu personaje solo queda en este navegador y otro puede usar tu nombre.'],
  pase: ['Jugar', 'Si cambias tu personaje aquí, se guarda en tu cuenta.'],
};

// Pestaña del menú: entrar con cuenta, crear una, invitado, o «Hola de nuevo» con la sesión guardada (pase)
function ponerModo(modo) {
  const conCuentas = estado.info?.cuentas === true;
  if (!conCuentas) modo = 'invitado';
  else if (modo === 'pase' && !estado.sesion) modo = 'entrar';
  if (!TEXTOS_MODO[modo]) modo = 'crear';
  if (modo !== 'pase') estado.modo = modo;
  $('pestanas').hidden = !conCuentas || modo === 'pase';
  for (const b of $('pestanas').querySelectorAll('button')) b.setAttribute('aria-selected', String(b.dataset.modo === modo));
  $('sesion').hidden = modo !== 'pase';
  if (modo === 'pase') $('sesion-nombre').textContent = estado.sesion.nombre;
  $('fila-nombre').hidden = modo === 'pase';
  $('nombre').required = modo !== 'pase';
  $('fila-contrasena').hidden = modo !== 'entrar' && modo !== 'crear';
  const edita = modo === 'actualizar';
  $('editar-cuenta').hidden = !conCuentas;
  $('editar-cuenta').textContent = edita ? 'Volver al inicio de sesión' : 'Cambiar usuario o contraseña';
  $('cambios-cuenta').hidden = !edita;
  $('fila-repetir').hidden = modo !== 'crear' && !edita;
  if (edita) $('fila-contrasena').hidden = false;
  for (const id of ['nueva-clave','repetir','contrasena','nuevo-nombre']) $(id).value = '';
  $('contrasena').autocomplete = modo === 'crear' ? 'new-password' : 'current-password';
  const [boton, explica] = TEXTOS_MODO[modo];
  $('boton').textContent = boton;
  $('explica').textContent = conCuentas ? explica : '';
  $('titulo-personaje').textContent = modo === 'entrar' || modo === 'pase' ? 'Tu personaje' : 'Elige tu personaje';
  form.dataset.modo = modo;
}

$('pestanas').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-modo]');
  if (!b) return;
  ponerModo(b.dataset.modo);
  $('error').textContent = '';
  (b.dataset.modo === 'entrar' && $('nombre').value ? $('contrasena') : $('nombre')).focus();
});

$('editar-cuenta').addEventListener('click', () => {
  $('error').textContent = '';
  if (estado.sesion) $('nombre').value = estado.sesion.nombre;
  ponerModo(form.dataset.modo === 'actualizar' ? (estado.sesion ? 'pase' : 'entrar') : 'actualizar');
});
$('otra-cuenta').addEventListener('click', () => {
  olvidarSesion();
  ponerModo('entrar');
  $('error').textContent = '';
  $('nombre').focus();
});

function leerGuardado() {
  try {
    const d = JSON.parse(localStorage.getItem(CLAVE_GUARDADO) || '{}');
    if (typeof d.nombre === 'string') $('nombre').value = d.nombre.slice(0, 16);
    if (typeof d.clave === 'string') $('clave').value = d.clave.slice(0, 200);
    // el personaje se comprueba al cargar la lista
    if (d.propio && typeof d.propio === 'object') estado.propio = limpiarPropio(d.propio);
    if (Number.isInteger(d.marco) && d.marco >= 0 && d.marco < 64) estado.marco = d.marco;
    if (d.apariencia?.base === PROPIO) estado.datos.apariencia = estado.propio = limpiarPropio(d.apariencia);
    else if (d.apariencia && esIdPersonaje(d.apariencia.base)) estado.datos.apariencia = { base: d.apariencia.base, colores: limpiarColores(d.apariencia.colores) };
    else if (esIdPersonaje(d.personaje)) estado.datos.apariencia = { base: d.personaje, colores: {} }; // de la versión anterior
    // quien ya jugaba de invitado sigue en esa pestaña; quien llega por primera vez, en «Crear cuenta»
    estado.modo = ['entrar', 'crear', 'invitado'].includes(d.modo) ? d.modo : (typeof d.nombre === 'string' && d.nombre ? 'invitado' : 'crear');
  } catch { /* nada guardado */ }
  try {
    const c = JSON.parse(localStorage.getItem(CLAVE_CUENTA) || 'null');
    const nombre = limpiarNombre(c?.nombre);
    if (nombre && typeof c.pase === 'string' && PASE.test(c.pase)) estado.sesion = { nombre, pase: c.pase };
  } catch { /* sin sesión */ }
}

function guardarPreferencias() {
  const d = estado.datos;
  const guardado = { clave: d.clave, apariencia: d.apariencia, propio: estado.propio, modo: estado.modo, nombre: $('nombre').value.slice(0, 16), marco: estado.marco };
  try { localStorage.setItem(CLAVE_GUARDADO, JSON.stringify(guardado)); } catch { /* sin almacenamiento */ }
}

// El marco elegido (como en Opciones del juego) es el de lo que se dibuja en el canvas: carteles, avisos, el
// cuadro de texto, la mochila y las opciones. Las ventanas de la página tienen su propio estilo (estilo.css).
function aplicarMarco() {
  if (marcos.listo) estado.marco = marcos.valido(estado.marco);
  $('marco-num').textContent = String(estado.marco + 1);
}

function cambiarMarco(d) {
  const n = marcos.listo ? marcos.n : 20;
  estado.marco = (((estado.marco + d) % n) + n) % n;
  aplicarMarco();
  guardarPreferencias();
  sonido.activar();
  sonido.efecto('seleccion');
}
$('marco-ant').addEventListener('click', () => cambiarMarco(-1));
$('marco-sig').addEventListener('click', () => cambiarMarco(1));

// Las letras del juego para la página (datos/interfaz/letras.ttf y letras-chicas.ttf, del extractor). Con ellas
// todas las ventanas se escriben como el juego (la clase con-letras de estilo.css); sin ellas, con las del sistema.
function cargarLetras() {
  if (!document.fonts?.load) return;
  Promise.all([document.fonts.load('16px "Quetzal"'), document.fonts.load('16px "Quetzal Chica"')]).then(([a, b]) => {
    if (!a.length || !b.length) return;
    estado.letras = true;
    document.documentElement.classList.add('con-letras');
  }).catch(() => {});
}

// La ventana de tu equipo (E, el botón de la barra o un clic en tu equipo de la izquierda)
function abrirEquipo(i = null) {
  if (estado.fase !== 'jugando' || iniciales.abierta || estado.dialogo || estado.viaje || estado.escena || estado.cine) return;
  if (!estado.combate) { avisar('Este servidor no tiene peleas.'); return; }
  if (editor.abierto && i === null && ventanas.activa === $('equipo')) { editor.cerrar(); return; }
  if (!editor.abierto || i !== null) editor.abrir(i);
  ventanas.mostrar($('equipo'));
}

function guardarSesion() {
  try { localStorage.setItem(CLAVE_CUENTA, JSON.stringify(estado.sesion)); } catch { /* sin almacenamiento */ }
}

function olvidarSesion() {
  estado.sesion = null;
  try { localStorage.removeItem(CLAVE_CUENTA); } catch { /* sin almacenamiento */ }
}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  sonido.activar();
  const modo = form.dataset.modo || 'invitado';
  $('error').classList.remove('guardado');
  const falla = (texto) => { $('error').textContent = texto; };
  const datos = {
    modo, nombre: '', contrasena: '', pase: '', clave: $('clave').value,
    apariencia: aparienciaLimpia(estado.datos.apariencia), cambiar: estado.tocado,
  };
  // Los archivos del selector pueden haberse actualizado mientras el servidor aún usa el catálogo anterior.
  const catalogo = estado.info?.personajes;
  const base = datos.apariencia.base;
  if (base !== PROPIO && (Array.isArray(catalogo) ? !catalogo.includes(base) : ['des', 'papuha'].includes(base))) {
    return falla('Reinicia el servidor y recarga la página para jugar con ' + nombrePersonaje(base) + '.');
  }
  if (modo === 'pase') {
    if (!estado.sesion) { ponerModo('entrar'); return; }
    datos.nombre = estado.sesion.nombre;
    datos.pase = estado.sesion.pase;
  } else {
    datos.nombre = limpiarNombre($('nombre').value);
    if (!datos.nombre) return falla('Usa un nombre con letras o números (máximo 16).');
  }
  if (modo === 'actualizar') {
    const nuevoNombre = $('nuevo-nombre').value.trim(), nuevaClave = $('nueva-clave').value;
    if (!$('contrasena').value) return falla('Escribe tu contraseña actual.');
    if (!nuevoNombre && !nuevaClave) return falla('Escribe el nuevo usuario o la nueva contraseña.');
    if (nuevoNombre && limpiarNombre(nuevoNombre) !== nuevoNombre) return falla('El nuevo usuario no es válido.');
    if (nuevaClave && nuevaClave.length < CONTRASENA_MIN) return falla('Usa al menos 6 caracteres.');
    if (nuevaClave !== $('repetir').value) return falla('Las nuevas contraseñas no coinciden.');
    const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    const solicitud = { t:'hola', v:PROTOCOLO, modo, clave:datos.clave, nombre:datos.nombre, contrasena:$('contrasena').value, nuevoNombre, nuevaClave };
    $('boton').disabled = true;
    falla('Guardando…');
    ws.onopen = () => { ws.send(JSON.stringify(solicitud)); solicitud.contrasena = solicitud.nuevaClave = ''; };
    let respuesta = false;
    ws.onmessage = e => {
      const r = JSON.parse(e.data);
      respuesta = true;
      if (r.t !== 'actualizada') return falla(r.texto || r.error || 'No se pudo actualizar tu cuenta.');
      olvidarSesion();
      ponerModo('entrar');
      $('nombre').value = r.nombre;
      guardarPreferencias();
      $('error').classList.add('guardado');
      falla('Cambios guardados. Entra con tus nuevos datos.');
    };
    ws.onclose = () => { $('boton').disabled = false; if (!respuesta) falla('Sin respuesta del servidor. Comprueba tus datos antes de reintentar.'); };
    return;
  }
  if (modo === 'entrar' || modo === 'crear') {
    const c = $('contrasena').value;
    if (modo === 'crear' && (c.length < CONTRASENA_MIN || c.length > CONTRASENA_MAX)) {
      return falla(`La contraseña debe tener de ${CONTRASENA_MIN} a ${CONTRASENA_MAX} caracteres.`);
    }
    if (modo === 'crear' && c !== $('repetir').value) return falla('Las dos contraseñas no son iguales.');
    if (modo === 'entrar' && !c) return falla('Escribe tu contraseña.');
    datos.contrasena = c;
  }
  estado.datos = datos;
  guardarPreferencias();
  $('boton').disabled = true;
  $('error').textContent = '';
  estado.intentos = 0;
  sonido.efecto('seleccion');
  conectar();
});

// ---------------------------------------------------------------- red

function conectar() {
  clearTimeout(estado.reintento);
  estado.rechazado = false;
  if (estado.fase !== 'perdido') estado.fase = 'conectando';
  const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  estado.ws = ws;
  ws.onopen = () => {
    const d = estado.datos;
    const hola = { t: 'hola', v: PROTOCOLO, modo: d.modo, clave: d.clave, apariencia: d.apariencia, cambiar: d.cambiar === true };
    if (d.modo === 'pase') hola.pase = d.pase;
    else hola.nombre = d.nombre;
    if (d.modo === 'entrar' || d.modo === 'crear') hola.contrasena = d.contrasena;
    enviar(hola);
  };
  const llega = enOrden(recibir, () => estado.ws === ws); // (los de la bienvenida, cuando ya cargó tu mapa)
  ws.onmessage = (e) => {
    let m;
    try { m = JSON.parse(e.data); } catch { return; }
    if (m && typeof m === 'object' && typeof m.t === 'string') llega(m);
  };
  ws.onclose = () => {
    if (estado.ws !== ws) return;
    estado.ws = null;
    conexionPerdida();
  };
}

function enviar(m) {
  if (estado.ws?.readyState === WebSocket.OPEN) estado.ws.send(JSON.stringify(m));
}

function conexionPerdida() {
  estado.trasPelea = null;
  evolucion.vaciar();
  if (estado.rechazado) { estado.fase = 'inicio'; return; }
  if (estado.fase === 'conectando') {
    estado.fase = 'inicio';
    mostrarFormulario('No pude conectar con el servidor. ¿Está encendido?');
    return;
  }
  estado.fase = 'perdido';
  const espera = ESPERAS[Math.min(estado.intentos, ESPERAS.length - 1)];
  estado.intentos++;
  estado.reintentoEn = performance.now() + espera * 1000;
  estado.reintento = setTimeout(conectar, espera * 1000);
}

// Al volver de otra app (o cuando regresa la red) no se espera la cuenta atrás: se reconecta de una vez
function reconectarYa() {
  if (document.hidden || estado.fase !== 'perdido' || estado.ws) return;
  estado.intentos = 0;
  conectar();
}
document.addEventListener('visibilitychange', reconectarYa);
for (const ev of ['pageshow', 'online']) window.addEventListener(ev, reconectarYa);

const entero = (v) => Number.isInteger(v) && Math.abs(v) < 4096;
const dirValida = (d) => Number.isInteger(d) && d >= 1 && d <= 4;

function jugadorDe(d) {
  if (!d || !entero(d.id) || !entero(d.x) || !entero(d.y) || !dirValida(d.dir)) return null;
  const nombre = limpiarNombre(d.nombre);
  if (!nombre) return null;
  const personaje = personajeValido(d.personaje);
  if (personaje === PROPIO) {
    const a = limpiarPropio({ partes: d.partes, colores: d.colores });
    return new Personaje({ ...d, nombre, personaje, colores: a.colores, partes: a.partes });
  }
  return new Personaje({ ...d, nombre, personaje, colores: personaje === d.personaje ? limpiarColores(d.colores) : {}, partes: null });
}

// Estado de la historia (bienvenida y mensaje 'historia'); todo se revisa
function ponerHistoria(h) {
  if (!h || typeof h !== 'object') { estado.historia = null; return; }
  const entero2 = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
  const antes = estado.historia?.ocultos ?? null;
  estado.historia = {
    activa: h.activa === true,
    cap: entero2(h.cap, 0, 99) ? h.cap : 0,
    total: entero2(h.total, 0, 99) ? h.total : 0,
    titulo: limpiarTexto(h.titulo, 80),
    objetivo: limpiarTexto(h.objetivo, 200),
    aparte: typeof h.aparte === 'string' ? limpiarTexto(h.aparte, 200) : '',
    medallas: Array.isArray(h.medallas) ? h.medallas.filter((x) => entero2(x, 1, 8)) : [],
    ocultos: new Set(Array.isArray(h.ocultos) ? h.ocultos.filter((a) => typeof a === 'string' && /^[a-z0-9-]{1,48}$/.test(a)) : []),
    // con quién toca hablar o pelear (ver dibujarMarcas)
    marcados: new Set(Array.isArray(h.actores) ? h.actores.filter((a) => typeof a === 'string' && /^[a-z0-9-]{1,48}$/.test(a)) : []),
    // y los del proyecto de la región que hacen falta (el líder que toca, el barquero que te lleva)
    claves: new Set(Array.isArray(h.claves) ? h.claves.filter((c) => typeof c === 'string' && /^[\w-]{1,64}$/.test(c)) : []),
    // el clima que la historia le pone a algunos mapas ({ mapa: nombre }, ver clima.js)
    climas: Object.fromEntries(Object.entries(h.climas && typeof h.climas === 'object' ? h.climas : {})
      .filter(([id, c]) => /^\d{1,3}\.\d{1,3}$/.test(id) && (CLIMAS.includes(c) || c === 'despejado')).slice(0, 400)),
    // dónde empieza la cinemática que toca: [[mapa, x, y]] (para la flecha, si ahí no te espera nadie)
    lugares: (Array.isArray(h.lugares) ? h.lugares : []).filter((l) => Array.isArray(l) && ID_MAPA.test(String(l[0])) && entero(l[1]) && entero(l[2])).slice(0, 8),
  };
  if (antes && estado.mundo?.mapa.id === '0.16' && !ventana.abierta &&
      antes.has('abedul-campo') !== estado.historia.ocultos.has('abedul-campo')) {
    sonido.musica(temaDe(estado.mundo.mapa, estado.historia));
  }
  // los que dejan de verse (terminó su parte) se van caminando (en una cinemática ya se vio cómo se iban)
  if (antes && !estado.cine && !estado.colaCine.length) for (const n of estado.mundo?.npcs ?? []) {
    if (n?.n?.actor && !antes.has(n.n.actor) && estado.historia.ocultos.has(n.n.actor) && !n.quitado) empezarSalida(n);
  }
  const hActual = estado.historia;
  avanceHistoria.textContent = hActual.cap >= hActual.total ? 'Historia completa'
    : 'Capítulo ' + hActual.cap + ' · Medallas ' + hActual.medallas.length + '/8';
  pista.textContent = hActual.objetivo;
  pistaAparte.textContent = hActual.aparte;
  pistaAparte.hidden = !hActual.aparte;
}

function abrirDialogoServidor(d) {
  const textos = d.textos.map(t => t.replaceAll('{HORA}', new Date().toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })));
  abrirDialogo(textos, null, d.braille);
  if (estado.dialogo) {
    estado.dialogo.servidor = d;
    if (d.braille) estado.dialogo.puntos = 0; // la pantalla que se ve en BRAILLE: al apretar A sale en letras
    if (d.fan) estado.dialogo.fan = [pantallasMias(textos.slice(0, d.fan[0]), d.braille).length, d.fan[1]];
    tocarFanfarria();
  }
  else {
    if (d.seguir && !d.opciones.length) enviar({ t: 'historia_seguir' });
    if (d.panel) menus.abrir(d.panel);
  }
}

// ¿Se puede mostrar ya lo que dice la historia? (no en pleno viaje, pelea propia ni chat)
function libreParaHistoria() {
  const yo = estado.yo;
  return yo && !yo.mov && !estado.dialogo && !estado.viaje && !(ventana.abierta && ventana.rol === 'jugador') && !iniciales.abierta && !estado.visto
    && !estado.sorpresa && !(estado.cine && !estado.cine.fija)
    && !estado.chatAbierto && estado.fase === 'jugando' && !(yo.pelea > 0) && !evolucion.abierta;
}

// Elegiste una opción (i) o cancelaste (null) en el menú del final de un diálogo de la historia
function cerrarOpciones(i) {
  if (!estado.opciones) return;
  const deCine = estado.opciones.cine === true;
  estado.opciones = null;
  estado.dialogo = null;
  if (deCine) { estado.cine?.c.seguir(i === 0 ? 1 : 0); sonido.efecto('seleccion'); return; } // Sí o No en una cinemática
  if (i !== null) enviar({ t: 'historia_seguir', opcion: i });
  sonido.efecto('seleccion');
}

async function recibir(m) {
  const yo = estado.yo;
  // con el ¡! en la cabeza la pelea todavía no se abre: lo que llegue de ella espera
  if (estado.sorpresa && typeof m.t === 'string' && m.t.startsWith('combate_')) { estado.sorpresa.cola.push(m); return; }
  // con la ventana de tu pelea abierta (p. ej. «Perdiste...»), el viaje al Centro Pokémon y todo lo que venga después
  // esperan a que la cierres; así no cambia el mapa detrás de la pelea
  // (lo de la misma pelea sí pasa: sus últimos textos y su fin)
  const deEsaPelea = m.t.startsWith('combate_') && m.pelea === ventana.pelea && ventana.pelea !== 0;
  if (estado.trasPelea && m.t !== 'bienvenida' && !deEsaPelea) { estado.trasPelea.push(m); return; }
  if (m.t === 'viaje' && ventana.abierta && ventana.rol === 'jugador') { estado.trasPelea = [m]; return; }
  if (['bienvenida', 'viaje', 'cruce', 'monticulos'].includes(m.t)) {
    estado.excavacion = { mapa: m.mapa, puntos: (Array.isArray(m.monticulos) ? m.monticulos : [])
      .slice(0, 3).filter(p => Array.isArray(p) && entero(p[0]) && entero(p[1])) };
    if (m.t === 'monticulos') return;
  }
  switch (m.t) {
    case 'bienvenida': {
      $('pendientes').replaceChildren(); cerrarReto();
      try { await cargarMundo(String(m.mapa)); } catch (e) {
        estado.rechazado = true; estado.ws?.close(); mostrarFormulario(e.message); return;
      }
      // con cuenta: desde ahora se vuelve a entrar con el pase y la contraseña se olvida
      const d = estado.datos;
      d.contrasena = '';
      $('contrasena').value = ''; $('repetir').value = '';
      if (m.cuenta && typeof m.cuenta === 'object') {
        const nombre = limpiarNombre(m.cuenta.nombre);
        const pase = typeof m.cuenta.pase === 'string' && PASE.test(m.cuenta.pase) ? m.cuenta.pase : d.pase;
        if (nombre && pase) {
          estado.sesion = { nombre, pase };
          Object.assign(d, { modo: 'pase', nombre, pase });
          guardarSesion();
        }
      }
      // cómo te ves según el servidor (el de tu cuenta, o el que elegiste)
      const ap = m.apariencia && typeof m.apariencia === 'object' && personajeValido(m.apariencia.base) === m.apariencia.base
        ? aparienciaLimpia(m.apariencia) : d.apariencia;
      d.apariencia = ap;
      d.cambiar = false;
      estado.tocado = false;
      if (ap.base === PROPIO) elegirPropio(ap, false);
      else elegirPersonaje(ap.base, false, ap.colores);
      guardarPreferencias();
      if (estado.sesion) ponerModo('pase');
      const nuevo = jugadorDe({ ...m, nombre: d.nombre, personaje: ap.base, colores: ap.colores, partes: ap.partes });
      if (!nuevo) return;
      nuevo.elev = m.elev ?? (celda(estado.mundo.mapa, nuevo.x, nuevo.y) & 15);
      estado.yo = nuevo;
      ponerHallazgos(m.hallazgos);
      estado.otros.clear();
      for (const d of Array.isArray(m.jugadores) ? m.jugadores : []) {
        const o = jugadorDe(d);
        if (o) estado.otros.set(o.id, o);
      }
      const volvio = estado.fase === 'perdido';
      estado.viaje = null;
      estado.colaDialogos = [];
      estado.colaCine = [];
      estado.cine = null;
      estado.opciones = null;
      estado.sorpresa = null;
      estado.trasPelea = null; // al volver a entrar el servidor dice dónde estás
      estado.mo = {}; // llega enseguida en su propio mensaje
      ponerHistoria(m.historia);
      ponerNpcs(m.npcs);
      ponerVecinos(m.npcsVecinos);
      ponerAcertijo(m.acertijo, true);
      ponerCierres(m.cierres);
      if (Number.isInteger(m.total)) estado.total = m.total;
      // peleas: equipo guardado en este navegador (el servidor lo revisa)
      estado.combate = m.combate?.activo === true;
      if (ventana.abierta) ventana.cerrar();
      // en la historia el equipo es el del servidor (el que atrapaste); sin ella, el guardado en este navegador
      const enHistoria = estado.historia?.activa === true;
      editor.configurar(m.combate, enHistoria ? (Array.isArray(m.combate?.equipo) ? m.combate.equipo : []) : equipoGuardado(),
        { historia: enHistoria, caja: m.caja });
      editor.ponerSigue(Number.isInteger(m.sigue) ? m.sigue : 0);
      // tu mochila y tu dinero (con cuenta, en la historia); de invitado no hay
      const mochila = m.mochila && typeof m.mochila === 'object' ? m.mochila : { objetos: null, dinero: 0 };
      actualizarSaldo(mochila); menus.recibirMochila(mochila);
      editor.ponerMochila(mochila.objetos);
      const guardado = enHistoria ? null : equipoGuardado();
      if (estado.combate && guardado) { estado.enviandoGuardado = true; enviar({ t: 'equipo', equipo: guardado }); }
      estado.fase = 'jugando';
      estado.intentos = 0;
      iniciales.cerrar();
      estado.escena = null;
      if (m.escena && typeof m.escena === 'object' && ['despertar', 'camioneta'].includes(m.escena.id)) empezarEscena(m.escena);
      form.hidden = true;
      $('regiones').hidden = true;
      menus.mostrar(true);
      menus.ponerAdmin(m.admin === true); // el botón de admin (K) solo si el servidor lo dice
      hud.mostrar(estado.combate);
      menus.cargarDatos().then(() => hud.pintar()).catch(() => {}); // los nombres y los PS de tu equipo
      ponerCartel();
      sonido.musica(temaDe(estado.mundo.mapa, estado.historia));
      sistema(volvio ? 'Reconectado.' : `Entraste. ${estado.otros.size ? `Hay ${estado.otros.size} más aquí.` : 'Por ahora estás solo.'}`);
      if (estado.historia && !estado.historia.activa) sistema('Entraste como invitado: paseas libre. Para jugar la historia, crea una cuenta.');
      break;
    }
    case 'historia': { // avanzaste en la historia (o cambió quién se ve)
      const antes = estado.historia?.cap;
      ponerHistoria(m);
      const h = estado.historia;
      if (m.nuevo === true && h?.activa && h.cap !== antes) {
        const fin = h.cap >= h.total;
        estado.colaDialogos.push({ textos: [fin ? `— ${h.titulo} —` : `— Capítulo ${h.cap} —`, ...(fin ? [] : [h.titulo])], opciones: [], seguir: false, orden: ++estado.orden });
        sonido.efecto('conexion');
      }
      break;
    }
    case 'dialogo': { // lo que dice un personaje de la historia (se muestra en cuanto se pueda)
      const textos = Array.isArray(m.textos) ? m.textos.filter((t) => typeof t === 'string').slice(0, 24).map((t) => t.slice(0, 600)) : [];
      const opciones = Array.isArray(m.opciones) ? m.opciones.filter((t) => typeof t === 'string').slice(0, 21).map((t) => limpiarTexto(t, 40)).filter(Boolean) : [];
      const paginas = Array.isArray(m.iniciales) ? m.iniciales.slice(0, 60) : null; // se revisan al abrir la pantalla
      const panel = m.panel === 'coliseo' ? 'coliseo' : null; // al cerrarlo se abre esa ventana (la RECEPCIONISTA del Coliseo)
      const fan = Array.isArray(m.fan) && m.fan.length === 2 && m.fan.every(Number.isInteger) ? m.fan : null; // [en qué texto, qué fanfarria]
      if (textos.length) estado.colaDialogos.push({ textos, opciones, seguir: m.seguir === true, iniciales: paginas, panel, fan, braille: m.braille === true, orden: ++estado.orden });
      if (estado.colaDialogos.length > 12) estado.colaDialogos.shift();
      break;
    }
    case 'cinematica': { // una escena de la ROM (se ve en cuanto se pueda, en su orden con los textos)
      const c = cineValida(m);
      if (c) estado.colaCine.push({ m: c, orden: ++estado.orden });
      break;
    }
    case 'cine_cierra': estado.colaCine.push({ cierra: true, orden: ++estado.orden }); break;
    case 'entra': { // alguien se conectó; si está en otro mapa solo llega el aviso
      const nombre = limpiarNombre(m.jugador?.nombre);
      if (!nombre || m.jugador.id === yo?.id) break;
      if (Number.isInteger(m.total)) estado.total = m.total;
      const o = enEsteMapa(m.jugador) ? jugadorDe(m.jugador) : null;
      if (o) estado.otros.set(o.id, o);
      sistema(`${nombre} entró.`);
      sonido.efecto('conexion');
      break;
    }
    case 'sale': {
      const o = estado.otros.get(m.id);
      const nombre = o?.nombre || limpiarNombre(m.nombre);
      if (o) estado.otros.delete(m.id);
      if (Number.isInteger(m.total)) estado.total = m.total;
      if (nombre) { sistema(`${nombre} salió.`); sonido.efecto('desconexion'); }
      break;
    }
    case 'viaje': // pasas a otro mapa (por una puerta, una salida o una escalera)
      if (!ID_MAPA.test(String(m.mapa)) || !entero(m.x) || !entero(m.y) || !dirValida(m.dir) || !yo) break;
      if (!estado.viaje) empezarViaje({ tipo: 'pisar' }); // no lo vimos venir: igual se hace el fundido
      // desde ya llegan los movimientos de los del otro mapa; los de aquí se siguen viendo quietos hasta el negro
      estado.viaje.viejos = new Map(estado.otros);
      estado.otros.clear();
      for (const d of Array.isArray(m.jugadores) ? m.jugadores : []) {
        const o = jugadorDe(d);
        if (o && o.id !== yo.id) estado.otros.set(o.id, o);
      }
      estado.viaje.datos = { mapa: String(m.mapa), x: m.x, y: m.y, dir: m.dir, warp: Number.isInteger(m.warp) ? m.warp : -1, surf: m.surf === true, bici: m.bici === true, npcs: m.npcs, npcsVecinos: m.npcsVecinos, acertijo: m.acertijo, cierres: m.cierres };
      break;
    case 'cierres': // se abrió (o se cerró) algo mientras estabas aquí
      if (estado.viaje?.datos?.mapa === m.mapa) estado.viaje.datos.cierres = m; else ponerCierres(m);
      break;
    case 'acertijo': // cambió algo del acertijo de este mapa (o del que se está cargando)
      if (estado.viaje?.datos) { if (estado.viaje.datos.mapa === m.mapa) estado.viaje.datos.acertijo = m; } else ponerAcertijo(m);
      break;
    case 'roca': { // la roca que empujaste (o no se pudo)
      if (m.mapa !== estado.mundo?.mapa.id) break;
      const n = Number.isInteger(m.i) ? estado.mundo.npcs[m.i] : null;
      if (!n || !entero(m.x) || !entero(m.y) || !dirValida(m.dir)) { sonido.efecto('choque'); break; }
      n.cola.push({ x: m.x, y: m.y, dir: m.dir, correr: false });
      sonido.efecto('empujon');
      if (m.cae === true) setTimeout(() => { n.quitado = true; sonido.efecto('roto'); }, 300);
      break;
    }
    case 'cruce': // pasaste por el borde a la ruta de al lado (el navegador ya te puso ahí al dar el paso)
      if (!ID_MAPA.test(String(m.mapa)) || !entero(m.x) || !entero(m.y) || !dirValida(m.dir) || !yo) break;
      if (estado.mundo?.mapa.id !== m.mapa) { // no lo vimos venir: se carga y ya
        try { await cargarMundo(String(m.mapa)); } catch { estado.ws?.close(); break; }
        yo.colocar(m.x, m.y, m.dir);
        yo.elev = celda(estado.mundo.mapa, m.x, m.y) & 15;
        yo.surf = m.surf === true;
        yo.bici = m.bici === true;
        ponerCartel();
        sonido.musica(temaDe(estado.mundo.mapa, estado.historia));
      }
      estado.otros.clear();
      for (const d of Array.isArray(m.jugadores) ? m.jugadores : []) {
        const o = jugadorDe(d);
        if (o && o.id !== yo.id) estado.otros.set(o.id, o);
      }
      ponerNpcs(m.npcs);
      ponerVecinos(m.npcsVecinos);
      ponerAcertijo(m.acertijo, true);
      ponerCierres(m.cierres);
      break;
    case 'npc': { // un NPC dio un paso o se giró (en tu mapa, o en uno pegado al tuyo: se ve desde el borde)
      if (!Number.isInteger(m.i) || m.i < 0 || !entero(m.x) || !entero(m.y) || !dirValida(m.dir) || typeof m.mapa !== 'string' || !estado.mundo) break;
      const aqui = m.mapa === estado.mundo.mapa.id;
      if (!aqui && !estado.mundo.mapa.conexiones.some((c) => c.a === m.mapa)) break;
      const mundo = aqui ? estado.mundo : estado.mundos.get(m.mapa);
      if (!mundo) { // ese mapa todavía se está cargando: se anota para cuando esté
        const sabido = estado.vecinos.get(m.mapa) ?? [];
        const e = sabido.find((q) => q[0] === m.i);
        if (e) e.splice(1, 3, m.x, m.y, m.dir); else if (sabido.length < 256) sabido.push([m.i, m.x, m.y, m.dir]);
        estado.vecinos.set(m.mapa, sabido);
        break;
      }
      const n = mundo.npcs[m.i];
      if (!n) break;
      if (typeof m.quitado === 'boolean') { n.quitado = m.quitado; break; } // un árbol o una roca: se quitó o volvió
      if (m.x === n.x && m.y === n.y) { n.cola.push({ giro: true, dir: m.dir }); n.quietoHasta = performance.now() + 6000; }
      else n.cola.push({ x: m.x, y: m.y, dir: m.dir, correr: false });
      break;
    }
    case 'llega': { // alguien llega a tu mapa por una puerta o salida
      const o = jugadorDe(m.jugador);
      if (!o || o.id === yo?.id || !enEsteMapa(m.jugador)) break;
      estado.otros.set(o.id, o);
      if (m.como === 'borde') { // entra caminando desde el mapa de al lado
        const [dx, dy] = DIRECCIONES[o.dir], { x, y, dir } = o;
        o.colocar(x - dx, y - dy, dir);
        o.cola.push({ x, y, dir, correr: m.correr === true });
        break;
      }
      const wd = Number.isInteger(m.warp) ? estado.mundo?.mapa.warps[m.warp] : null;
      if (wd?.sale && Math.abs(wd.x - o.x) + Math.abs(wd.y - o.y) === 1) { // sale de la puerta caminando
        const { x, y, dir } = o;
        o.colocar(wd.x, wd.y, dir);
        o.cola.push({ x, y, dir, correr: false });
        if (wd.anim !== undefined) { animarPuerta(wd, 'abierta'); o.cerrarTras = wd; }
      }
      break;
    }
    case 'se_va': { // alguien se va de tu mapa: termina sus pasos (y entra por la puerta) y desaparece
      const o = estado.otros.get(m.id);
      if (!o) break;
      if (m.como === 'puerta') {
        const fin = o.cola.filter((p) => !p.giro).pop() || o;
        const i = warpEn(estado.mundo.mapa, fin.x, fin.y - 1, 0, (w) => w.tipo === 'puerta');
        const w = i >= 0 ? estado.mundo.mapa.warps[i] : null;
        if (w) {
          o.cola.push({ x: w.x, y: w.y, dir: 2, correr: false });
          if (w.anim !== undefined) { animarPuerta(w, 'abrir'); o.cerrarTras = w; }
        }
      }
      o.seVa = true;
      break;
    }
    case 'paso': {
      const o = estado.otros.get(m.id);
      if (o && entero(m.x) && entero(m.y) && dirValida(m.dir)) o.cola.push({ x: m.x, y: m.y, elev: m.elev, dir: m.dir, correr: m.correr === true, surf: m.surf === true, salto: m.salto === true, bici: m.bici === true, desliza: [1, 2].includes(m.desliza) ? m.desliza : 0 });
      break;
    }
    case 'bici': { // alguien (o tú) se montó en su BICI o se bajó
      const o = m.id === yo?.id ? yo : estado.otros.get(m.id);
      if (!o || typeof m.montado !== 'boolean') break;
      if (o === yo && yo.bici !== m.montado) sonido.efecto('seleccion');
      o.bici = m.montado;
      if (o.bici) o.seguidor?.guardar(); // tu POKéMON espera en su POKé BALL
      break;
    }
    case 'gira': {
      const o = estado.otros.get(m.id);
      if (o && dirValida(m.dir)) o.cola.push({ giro: true, dir: m.dir });
      break;
    }
    case 'corrige':
      if (estado.cine && !estado.cine.fija && m.mapa === estado.mundo?.mapa.id) break; // un paso que ya no contaba: la escena te mueve
      if (estado.viaje && !estado.viaje.datos) cancelarViaje(''); // el paso que llevaba a la escalera no valió
      if (yo && ID_MAPA.test(String(m.mapa)) && m.mapa !== estado.mundo?.mapa.id) { // el paso al otro mapa no valió
        try { await cargarMundo(String(m.mapa)); } catch { estado.ws?.close(); break; }
        ponerCartel();
        sonido.musica(temaDe(estado.mundo.mapa, estado.historia));
      }
      if (yo && entero(m.x) && entero(m.y) && dirValida(m.dir)) {
        yo.colocar(m.x, m.y, m.dir);
        yo.elev = m.elev ?? (celda(estado.mundo.mapa, m.x, m.y) & 15);
        yo.surf = m.surf === true;
        yo.bici = m.bici === true;
        yo.giro = dirValida(m.giro) ? m.giro : 0;
        yo.espera = 0;
      }
      break;
    case 'mo': // las MO que ya puedes usar fuera de las peleas
      if (m.puede?.bici === true && estado.mo.bici === false) avisar(document.body.classList.contains('con-mando')
        ? '¡Ya puedes usar la BICI! Toca su botón para montarte o bajarte.' : '¡Ya puedes usar la BICI! Pulsa U para montarte o bajarte.');
      estado.mo = Object.fromEntries([...MOS, 'bici'].map((k) => [k, m.puede?.[k] === true]));
      break;
    case 'elige_region': { // la primera vez (o de invitado): ¿en qué región juegas?
      const lista = (Array.isArray(m.regiones) ? m.regiones : []).filter((r) => r && typeof r.id === 'string' && /^[a-z]{1,20}$/.test(r.id)).slice(0, 8);
      if (!lista.length) break;
      if (estado.region && lista.some((r) => r.id === estado.region)) { enviar({ t: 'region', region: estado.region }); break; } // al reconectar
      mostrarRegiones(lista, typeof m.aviso === 'string' ? limpiarTexto(m.aviso, 200) : '');
      break;
    }
    case 'chat': {
      const texto = limpiarTexto(m.texto, CHAT_MAX), nombre = limpiarNombre(m.nombre);
      if (!texto || !nombre) break;
      const color = Number.isInteger(m.id) ? colorDe(m.id) : '#fff';
      agregarMensaje({ nombre, texto, color });
      if (m.id !== yo?.id) sonido.efecto('seleccion');
      break;
    }
    case 'peleando': {
      const p = m.id === yo?.id ? yo : estado.otros.get(m.id);
      if (p && Number.isInteger(m.pelea) && m.pelea >= 0) p.pelea = m.pelea;
      break;
    }
    case 'combate':
      // un salvaje en la hierba: primero el ¡! sobre tu cabeza; la pelea se abre al terminar (ver avanzarSorpresa)
      if (m.tipo === 'salvaje' && m.rol === 'jugador' && yo && estado.mundo && !estado.sorpresa && !estado.viaje && !ventana.abierta
        && salvajesEn(estado.mundo.mapa, yo.x, yo.y, yo.surf)) {
        teclas.clear();
        estado.sorpresa = { m, t: 0, cola: [] };
        break;
      }
      empezarCombate(m);
      break;
    case 'combate_ev': ventana.eventos(m); break;
    case 'combate_pide': ventana.pedir(m); break;
    case 'combate_error': ventana.error(m); break;
    case 'combate_espera': ventana.esperar(m.texto); break;
    case 'combate_fin':
      ventana.fin(m);
      if (ventana.abierta && ventana.terminada && $('combate').hasAttribute('data-mini')) ventanas.mostrar($('combate'));
      break;
    case 'seguidor': { // cambió el POKéMON que sigue a alguien (a ti también: con el lugar que elegiste)
      const p = m.id === yo?.id ? yo : estado.otros.get(m.id);
      p?.ponerSeguidor(m.seguidor);
      if (p && p === yo && Number.isInteger(m.sigue)) editor.ponerSigue(m.sigue);
      break;
    }
    case 'equipo_ok':
      estado.enviandoGuardado = false;
      if (['pelea', 'comercio', 'historia', 'caja', 'mochila', 'curar', 'evolucion', 'guarderia', 'mote'].includes(m.desde)) editor.actualizado(m.equipo, m.desde, m.caja);
      else editor.aceptado(m.equipo);
      break;
    case 'mote_pide': // el INSPECTOR de los MOTES: se escribe en la ventana del equipo
      if (Number.isInteger(m.i) && editor.actual[m.i]) { abrirEquipo(m.i); editor.pedirMote(m.i); }
      break;
    case 'evolucion': case 'evoluciono': case 'huevo': evolucion.recibir(m); break; // subió de nivel: ¿evoluciona?; se abrió un HUEVO
    case 'hallazgos': ponerHallazgos(m); break;
    case 'mochila': actualizarSaldo(m); menus.recibirMochila(m); editor.ponerMochila(m.objetos); break;
    case 'tienda': teclas.clear(); menus.abrirTienda(m); editor.ponerMochila(m.objetos); break;
    case 'curados': sonido.efecto('curar'); break;
    case 'te_vio': { // un entrenador del camino te vio (o un personaje de la historia: trae su camino)
      const n = estado.mundo?.npcs.find((o) => o?.i === m.i);
      const ruta = n && m.historia === true ? rutaValida(n, m.ruta) : null;
      if (ruta) {
        teclas.clear();
        sonido.efecto('admiracion');
        if (ruta.length) n.dir = dirHacia(n, { x: ruta[0][0], y: ruta[0][1] });
        else if (estado.yo) n.dir = dirHacia(n, estado.yo);
        estado.vuelta = null;
        estado.visto = { npc: n, ruta, t: 0, historia: true };
        estado.regreso = { npc: n, x: n.x, y: n.y, dir: n.dir };
      } else if (n && Number.isInteger(m.pasos) && m.pasos >= 0 && m.pasos <= 8) {
        teclas.clear();
        sonido.efecto('admiracion');
        if (dirValida(m.dir)) n.cola.push({ giro: true, dir: m.dir }); // hacia donde miraba al verte (lo sabe el servidor)
        estado.visto = { npc: n, pasos: m.pasos, t: 0 };
        estado.regreso = { npc: n, x: n.x, y: n.y, dir: dirValida(m.dir) ? m.dir : n.dir };
      }
      break;
    }
    case 'perfil': case 'dex': case 'conectados': case 'amigos': case 'trato_pide': case 'trato': case 'mercado': case 'admin': case 'coliseo': case 'vuelo': case 'casino': case 'guarderia': case 'paneles': case 'concurso': case 'licua': case 'base': case 'frente':
      menus.recibir(m);
      break;
    case 'coliseo_anuncio': { // el torneo de la Isla Coliseo: a todo el servidor (arriba y en el chat)
      espectaculo.anuncio(m);
      const texto = limpiarTexto(m.texto, 200);
      if (texto) sistema(texto);
      break;
    }
    case 'coliseo_inicio':
      if (!ventana.abierta && estado.mundo?.mapa.id === '91.0') {
        fuegos($('pantalla'));
        const tema = ventana.musicas?.victoriaLiga;
        if (tema) {
          sonido.musica(tema);
          setTimeout(() => {
            if (!ventana.abierta && sonido.idMusica === tema && estado.mundo?.mapa.id === '91.0') sonido.musica(temaDe(estado.mundo.mapa, estado.historia));
          }, 5100);
        }
      }
      break;
    case 'coliseo_final': if (!ventana.abierta || espectaculo.tira) espectaculo.final(m); break; // la entrada de los finalistas
    case 'coliseo_campeon': if (!ventana.abierta || espectaculo.tira) espectaculo.campeon(m); break; // el trofeo
    case 'coliseo_gradas': espectaculo.gradas(m); break; // quién mira la pelea del torneo
    case 'equipo_error': {
      const texto = limpiarTexto(m.texto, 160);
      if (estado.enviandoGuardado) { // el que tenías guardado en este navegador: se arregla (movimientos que ya no valen) o se deja el inicial
        estado.enviandoGuardado = false;
        editor.reparar().then((listo) => sistema(listo
          ? 'Tu equipo guardado tenía movimientos que tus Pokémon no pueden aprender: se cambiaron por los de su nivel.'
          : `Tu equipo guardado no sirve aquí (${texto}); usas el inicial.`));
        break;
      }
      if (Array.isArray(m.equipo)) editor.actualizado(m.equipo, 'historia'); // la historia te devuelve tu equipo de verdad
      editor.rechazado(texto);
      break;
    }
    case 'pendiente': {
      const tipo = m.tipo === 'reto' ? 'reto' : 'trato';
      const anterior = $('cancelar-'+tipo);
      if (m.fin) { if (anterior?.dataset.id === String(m.id)) anterior.remove(); break; }
      anterior?.remove();
      const b = document.createElement('button');
      b.id = 'cancelar-'+tipo;
      b.dataset.id = m.id;
      b.textContent = (tipo === 'reto' ? 'Cancelar reto' : 'Cancelar intercambio') + ' · ' + m.nombre;
      b.onclick = () => { enviar({ t:tipo+'_cancelar',id:m.id }); b.remove(); };
      $('pendientes').append(b);
      setTimeout(() => b.remove(),m.ms);
      break;
    }
    case 'trato_retirado': menus.pedidos.delete(m.id); menus.pintarSolicitud(); break;
    case 'reto_retirado': if (estado.reto?.id === m.id) cerrarReto(); break;
    case 'reto': {
      const nombre = limpiarNombre(m.nombre);
      if (nombre && Number.isInteger(m.id)) abrirReto(m.id, nombre, m.doble);
      break;
    }
    case 'cubos': editor.recibirCubos(m); break; // los POKéCUBOS de tu TUBO
    case 'marcador': marcador.recibir(m); break; // el SAFARI, un concurso: cómo vas
    case 'aviso': {
      const texto = limpiarTexto(m.texto, 160);
      if (texto) { avisar(texto); sistema(texto); }
      break;
    }
    case 'error': {
      const texto = m.texto === '' ? '' : limpiarTexto(m.texto, 160) || 'Error del servidor.'; // (sin texto: solo no pasas por esa puerta)
      menus.recibir(m);
      if (m.fatal === true) {
        estado.rechazado = true;
        estado.yo = null;
        estado.otros.clear();
        estado.fase = 'inicio';
        mostrarFormulario(texto);
        if (m.codigo === 'pase') { // la sesión guardada ya no sirve: hay que escribir la contraseña
          $('nombre').value = estado.sesion?.nombre ?? estado.datos.nombre;
          olvidarSesion();
          ponerModo('entrar');
        } else if (m.codigo === 'nombre_cuenta') ponerModo('entrar');
        else if (m.codigo === 'sin_cuentas') ponerModo('invitado');
      } else if (m.codigo === 'viaje') {
        cancelarViaje(texto);
      } else if (m.codigo === 'reemplazado') {
        estado.rechazado = true;
        estado.fase = 'inicio';
        estado.yo = null;
        mostrarFormulario(texto);
      } else avisar(texto);
      break;
    }
    default:
  }
}

// ---------------------------------------------------------------- mensajes en pantalla

function agregarMensaje(m) {
  estado.mensajes.push({ ...m, t: performance.now() });
  if (estado.mensajes.length > 30) estado.mensajes.shift();
}
const sistema = (texto) => agregarMensaje({ nombre: '', texto, color: '#a9b8c2' });
const avisar = (texto) => { estado.aviso = { texto, hasta: performance.now() + 2500 }; };

// ---------------------------------------------------------------- peleas: retos y mirar

function cercano(filtro, max) {
  const yo = estado.yo;
  let mejor = null, d0 = Infinity;
  for (const o of estado.otros.values()) {
    if (!filtro(o)) continue;
    const d = Math.abs(o.x - yo.x) + Math.abs(o.y - yo.y);
    if (d < d0 && d <= max) { d0 = d; mejor = o; }
  }
  return mejor;
}

function mirarPelea(o) {
  if (!estado.combate) return avisar('Este servidor no tiene peleas.');
  const p = o || cercano((x) => x.pelea > 0, 20);
  if (!p) return avisar('No hay nadie peleando cerca.');
  enviar({ t: 'espectar', id: p.id });
}

function actualizarSaldo(m) {
  $('saldo').hidden = m.objetos == null || !Number.isFinite(m.dinero);
  $('saldo').textContent = '₽ ' + Number(m.dinero).toLocaleString('es-MX');
}
function retar() {
  if (!estado.combate) return avisar('Este servidor no tiene peleas.');
  const p = cercano((x) => !x.pelea, 4);
  if (!p) return avisar('Acércate a alguien para retarlo (R).');
  if (estado.reto || $('cancelar-reto')) return avisar('Responde o cancela el reto pendiente.');
  const titulo = document.createElement('p');
  titulo.textContent = 'Retar a ' + p.nombre;
  cajaReto.replaceChildren(titulo);
  for (const opcion of ['Individual','Doble','Cancelar']) {
    const b = document.createElement('button');
    b.textContent = opcion;
    b.onclick = () => {
      if (opcion !== 'Cancelar') enviar({ t:'retar', id:p.id, doble:opcion === 'Doble' });
      cerrarReto();
    };
    cajaReto.append(b);
  }
  cajaReto.hidden = false;
  cajaReto.querySelector('button').focus();
}

const cajaReto = $('reto');
function abrirReto(id, nombre, doble) {
  estado.reto = { id, hasta: performance.now() + 30000 };
  const si = document.createElement('button'), no = document.createElement('button');
  si.type = no.type = 'button';
  si.textContent = 'Aceptar (Y)';
  no.textContent = 'Rechazar (N)';
  si.addEventListener('click', () => responderReto(true));
  no.addEventListener('click', () => responderReto(false));
  const p = document.createElement('p');
  p.textContent = `¡${nombre} te reta a una pelea${doble ? " doble" : " individual"}!`;
  cajaReto.replaceChildren(p, si, no);
  cajaReto.hidden = false;
  sonido.efecto('ventana');
}
function responderReto(si) {
  if (!estado.reto) return;
  enviar({ t: 'responder', id: estado.reto.id, si });
  cerrarReto();
}
function cerrarReto() { estado.reto = null; cajaReto.hidden = true; }

$('lienzo').addEventListener('click', (e) => {
  if (estado.fase !== 'jugando' || ventana.abierta) return;
  const r = lienzo.getBoundingClientRect();
  const x = ((e.clientX - r.left) * lienzo.width) / r.width, y = ((e.clientY - r.top) * lienzo.height) / r.height;
  if (iniciales.abierta) { const { ox, oy, VW, VH } = estado.cam; iniciales.clic((x - ox) / estado.S, (y - oy) / estado.S, VW, VH); return; }
  const z = (estado.zonas || []).find((q) => x >= q.x && x <= q.x + q.w && y >= q.y && y <= q.y + q.h);
  if (z) mirarPelea(estado.otros.get(z.id));
});

// ---------------------------------------------------------------- teclado

const DIR_TECLA = {
  ArrowDown: 1, KeyS: 1, ArrowUp: 2, KeyW: 2, ArrowLeft: 3, KeyA: 3, ArrowRight: 4, KeyD: 4,
};
// como en el juego (y en las peleas): Z o espacio es el botón A (hablar, leer, seguir), Shift o X el B (correr: un toque lo prende y otro lo apaga)
const CORRER = new Set(['ShiftLeft', 'ShiftRight', 'KeyX']);
const BOTON_A = new Set(['KeyZ', 'Space']);
const teclas = new Map();
let orden = 0;

const peleando = () => ventana.abierta && ventana.rol === 'jugador';
// A qué ventana van las teclas: la que tocaste (si está delante; el objetivo de la historia no cuenta) o, si estás
// peleando, tu pelea aunque hayas tocado el mapa
function panelDeTeclas() {
  const id = ventanas.foco === ventanas.activa ? ventanas.foco?.dataset.ventana : null;
  return id && id !== 'historia' ? id : peleando() ? 'combate' : null;
}

function procesarTecla(e) {
  if (estado.fase !== 'jugando' || document.activeElement === entradaChat) return;
  sonido.activar(); // por si el navegador pausó el audio
  if (escribiendo(e.target) && e.code !== 'Escape') return;
  if (e.target instanceof HTMLButtonElement && ['Space','Enter','NumpadEnter'].includes(e.code) && e.target.matches(':focus-visible')) return;
  if (!estado.reto && !cajaReto.hidden) {
    const opciones = [...cajaReto.querySelectorAll('button')];
    const i = Math.max(0,opciones.indexOf(document.activeElement));
    if (DIR_TECLA[e.code]) opciones[(i+([1,4].includes(DIR_TECLA[e.code]) ? 1 : 2)) % 3].focus();
    else if (!e.repeat && (e.code === 'Escape' || e.code === 'KeyX')) cerrarReto();
    else if (!e.repeat && (BOTON_A.has(e.code) || e.code === 'Enter')) opciones[i]?.click();
    e.preventDefault();
    return;
  }
  if (estado.reto && !e.repeat && (e.code === 'KeyY' || e.code === 'KeyN') && !(editor.abierto && e.target instanceof HTMLInputElement)) {
    e.preventDefault();
    responderReto(e.code === 'KeyY');
    return;
  }
  if (evolucion.tecla(e)) { e.preventDefault(); return; }
  if (iniciales.abierta) { // la pantalla de iniciales: flechas, A y B como en el juego
    e.preventDefault();
    iniciales.tecla({
      dir: DIR_TECLA[e.code] ?? 0, a: BOTON_A.has(e.code) || e.code === 'Enter' || e.code === 'NumpadEnter',
      b: e.code === 'KeyX' || e.code === 'Escape' || e.code === 'Backspace', repetida: e.repeat,
    });
    return;
  }
  if (estado.opciones) { // menú de opciones de la historia: arriba y abajo para elegir, A acepta, B cancela
    e.preventDefault();
    const o = estado.opciones, dir = DIR_TECLA[e.code];
    if (dir === 1 || dir === 2) { o.i = (o.i + (dir === 1 ? 1 : -1) + o.lista.length) % o.lista.length; sonido.efecto('seleccion'); }
    else if (e.repeat) return;
    else if (BOTON_A.has(e.code) || e.code === 'Enter' || e.code === 'NumpadEnter') cerrarOpciones(o.i);
    else if (e.code === 'KeyX' || e.code === 'Escape' || e.code === 'Backspace') cerrarOpciones(null);
    return;
  }
  if (estado.dialogo) { // con el cuadro de texto abierto, A, B o Enter siguen (y nada más)
    if (BOTON_A.has(e.code) || CORRER.has(e.code) || e.code === 'Enter' || e.code === 'NumpadEnter') {
      e.preventDefault();
      if (!e.repeat) seguirDialogo();
    } else if (DIR_TECLA[e.code]) e.preventDefault();
    return;
  }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const activa = ventanas.activa, id = activa?.dataset.ventana;
  const propia = peleando();
  if (e.code === 'KeyQ' && estado.historia?.activa) {
    e.preventDefault();
    if (!e.repeat) ventanas.plegar(objetivo);
    return;
  }
  if (e.code === 'Escape' && activa) {
    e.preventDefault();
    if (e.repeat) return;
    if (id === 'historia') ventanas.plegar(objetivo,true);
    else if (id === 'equipo') editor.tecla(e);
    else if (id === 'combate') ventana.tecla(e);
    else menus.cerrar(id);
    return;
  }
  if (e.code === 'KeyV' && ventana.abierta) {
    e.preventDefault();
    if (!e.repeat) ventanas.mostrar($('combate'));
    return;
  }
  // Las teclas (WASD igual que las flechas) van al panel que las tiene, nunca a los de detrás; lo que ese panel no usa
  // sigue de largo. Mirando una pelea ajena se puede caminar; en la tuya, no.
  const panel = panelDeTeclas();
  if (panel === 'combate' ? (propia || !DIR_TECLA[e.code]) && ventana.tecla(e) : panel === 'equipo' ? editor.tecla(e) : panel && menus.tecla(e, panel)) {
    e.preventDefault();
    return;
  }
  if (propia && (BOTON_A.has(e.code) || DIR_TECLA[e.code] || CORRER.has(e.code))) { e.preventDefault(); return; }
  if (BOTON_A.has(e.code) && !e.repeat && !e.ctrlKey && !e.altKey && !e.metaKey) { e.preventDefault(); hablar(); return; }
  if (!e.repeat && !e.ctrlKey && !e.altKey && !e.metaKey) {
    if (e.code === 'KeyE') { e.preventDefault(); abrirEquipo(); return; }
    if (e.code === 'KeyV') { e.preventDefault(); mirarPelea(); return; }
    if (e.code === 'KeyR') { e.preventDefault(); retar(); return; }
    if (e.code === 'KeyF') { e.preventDefault(); pantallaCompleta(); return; }
    if (e.code === 'KeyU') { e.preventDefault(); alternarBici(); return; }
    if (menus.teclaGlobal(e)) { e.preventDefault(); return; }
    // + acerca, - aleja (con e.key para que sirva en teclados españoles, ingleses y el numérico)
    if (e.key === '+' || e.key === '=') { e.preventDefault(); cambiarZoom(1); return; }
    if (e.key === '-' || e.key === '_') { e.preventDefault(); cambiarZoom(-1); return; }
  }
  if ((e.code === 'KeyT' || e.code === 'Enter' || e.code === 'NumpadEnter') && !e.repeat) {
    e.preventDefault();
    abrirChat();
    return;
  }
  if (e.code === 'KeyM' && !e.repeat) {
    estado.aviso = null;
    avisar(sonido.alternarMudo() ? 'Sonido apagado (M para encenderlo)' : 'Sonido encendido');
    return;
  }
  if (CORRER.has(e.code)) { // (la B del celular no: allí está el botón Correr)
    e.preventDefault();
    if (e.repeat || e.tactil) return;
    estado.aviso = null;
    avisar(mando.alternarCarrera() ? 'Correr activado (Shift o X para apagarlo)' : 'Correr desactivado');
    return;
  }
  if (DIR_TECLA[e.code]) {
    e.preventDefault();
    if (!teclas.has(e.code)) teclas.set(e.code, ++orden);
    if (!e.repeat) toque = DIR_TECLA[e.code];
  }
}
addEventListener('keydown', procesarTecla);
addEventListener('focusin', e => {
  if (escribiendo(e.target)) { teclas.clear(); toque = 0; }
});
addEventListener('keyup', (e) => teclas.delete(e.code));
addEventListener('blur', () => { teclas.clear(); toque = 0; });

// Un toque muy rápido (soltar antes del siguiente cuadro) cuenta igual: gira o da un paso.
let toque = 0;

function direccionPulsada() {
  let dir = 0, mayor = -1;
  for (const [c, o] of teclas) if (DIR_TECLA[c] && o > mayor) { mayor = o; dir = DIR_TECLA[c]; }
  return dir || toque;
}
const corriendo = () => mando.corre();

const mando = instalarMando({
  pulsar(code, repeat) {
    const panel = panelDeTeclas(), enMapa = !estado.dialogo && !estado.opciones && !iniciales.abierta;
    if (enMapa && code === 'KeyX' && !['combate', 'mochila', 'tienda'].includes(panel)) code = 'Escape';
    procesarTecla({ code, repeat, tactil: true, target: null, preventDefault() {} });
    return code;
  },
  soltar(code) { teclas.delete(code); },
  limpiar() { teclas.clear(); toque = 0; },
});

// ¿Donde estás se puede BUCEAR, o salir a la superficie?
const seBucea = () => Boolean(estado.mundo && (estado.mundo.mapa.sumergido || bucearEn(estado.mundo.mapa, estado.yo.x, estado.yo.y)));

// La BICI: te montas o te bajas (el servidor dice si aquí se puede, o dónde conseguir una)
function alternarBici() {
  const yo = estado.yo;
  if (!yo || estado.fase !== 'jugando' || estado.viaje || estado.dialogo || estado.cine || yo.pelea > 0) return;
  estado.aviso = null;
  if (seBucea()) { if (!yo.mov) enviar({ t: 'bucear' }); return; } // en el agua la misma tecla es para BUCEAR
  enviar({ t: 'bici', montar: !yo.bici });
}

function abrirChat() {
  teclas.clear();
  estado.chatAbierto = true;
  entradaChat.hidden = false;
  entradaChat.value = '';
  entradaChat.focus();
  sonido.efecto('ventana');
}

function cerrarChat() {
  estado.chatAbierto = false;
  entradaChat.hidden = true;
  entradaChat.blur();
}

function enviarChat() {
  const texto = limpiarTexto(entradaChat.value, CHAT_MAX);
  if (texto) enviar({ t: 'chat', texto });
  cerrarChat();
}
// Conserva el foco y el teclado hasta enviar, incluso con un teclado virtual sin Enter.
$('enviar-chat').addEventListener('pointerdown', e => e.preventDefault());
$('enviar-chat').addEventListener('click', enviarChat);
entradaChat.addEventListener('keydown', (e) => {
  e.stopPropagation();
  if (e.isComposing) return;
  if (e.key === 'Enter') {
    e.preventDefault();
    enviarChat();
  } else if (e.key === 'Escape') {
    e.preventDefault();
    cerrarChat();
  }
});
entradaChat.addEventListener('blur', () => { if (estado.chatAbierto) cerrarChat(); });

// ---------------------------------------------------------------- puertas y salidas

// El servidor nuevo dice en /info que deja pasar a otros mapas; con uno viejo las puertas siguen cerradas
const viajesActivos = () => estado.info?.viajes === true;
const enEsteMapa = (d) => d?.mapa === undefined || d.mapa === estado.mundo?.mapa.id;

function ponerCartel() { // el nombre del lugar al llegar, si el mapa lo muestra (en los interiores no)
  const mapa = estado.mundo.mapa;
  const ahora = performance.now();
  estado.cartel = mapa.mostrarNombre === false ? null : { texto: mapa.nombre, desde: ahora, hasta: ahora + 4000 };
}

// Puerta abriéndose ('abrir', y se queda abierta), cerrándose ('cerrar') o ya abierta ('abierta'): cuadros de
// datos/mapas/<id>-puertas.png puestos sobre la puerta y la casilla de arriba (-1 = la puerta cerrada del mapa)
function animarPuerta(w, modo) {
  if (w?.anim === undefined || !estado.mundo?.puertas) return;
  const seq = { abrir: [-1, 0, 1, 2], cerrar: [2, 1, 0, -1], abierta: [2] }[modo];
  estado.animPuertas.set(`${w.x},${w.y}`, { x: w.x, y: w.y, fila: w.anim, tam: w.tam, seq, t: 0, quedar: modo !== 'cerrar' });
}

// Fases (en cuadros de 1/60 s), como DoDoorWarp/DoWarp y Task_ExitDoor del juego:
//   puerta: abriendo (la puerta se abre) -> entrando (caminas adentro) -> cerrando (desapareces, se cierra) ->
//   todas: saliendo (fundido a negro; el servidor ya mandó a dónde) -> cargando -> llegando (fundido desde negro) ->
//   si llegas por una puerta o escalera de casa: paso (sales caminando y la puerta se cierra detrás).
function empezarViaje({ tipo, dir = 0, warp = null }) {
  const yo = estado.yo;
  estado.viaje = { tipo, fase: tipo === 'puerta' ? 'abriendo' : 'saliendo', t: 0, datos: null, puerta: warp, antes: { x: yo.x, y: yo.y, dir: yo.dir, elev: yo.elev } };
  teclas.clear();
  toque = 0;
  if (tipo === 'puerta') {
    yo.dir = 2;
    sonido.efecto(warp.son);
    animarPuerta(warp, 'abrir');
  } else {
    if (dir) yo.dir = dir;
    sonido.efecto('salida');
  }
  if (tipo !== 'pisar') enviar({ t: 'pasar', dir }); // las escaleras las nota el servidor con el paso
}

function cancelarViaje(texto) {
  const v = estado.viaje;
  if (!v) return;
  estado.viaje = null;
  if (!v.datos) {
    const yo = estado.yo;
    yo.colocar(v.antes.x, v.antes.y, v.antes.dir);
    yo.elev = v.antes.elev;
    if (v.puerta) estado.animPuertas.delete(`${v.puerta.x},${v.puerta.y}`);
  }
  if (texto) avisar(texto);
}

// Una vez por cuadro (60 por segundo)
function avanzarViaje() {
  const v = estado.viaje, yo = estado.yo;
  v.t++;
  switch (v.fase) {
    case 'abriendo':
      if (v.t >= 4 * CUADRO_PUERTA) { yo.empezar(0, -1, false); v.fase = 'entrando'; v.t = 0; }
      break;
    case 'entrando':
      if (!yo.mov) { v.oculto = true; animarPuerta(v.puerta, 'cerrar'); v.fase = 'cerrando'; v.t = 0; }
      break;
    case 'cerrando':
      if (v.t >= 4 * CUADRO_PUERTA) { v.fase = 'saliendo'; v.t = 0; }
      break;
    case 'saliendo':
      if (v.t >= FUNDIDO && v.datos) { v.fase = 'cargando'; llegar(v); }
      else if (v.t > ESPERA_VIAJE) cancelarViaje('El servidor no respondió; inténtalo otra vez.');
      break;
    case 'llegando':
      if (v.t < FUNDIDO) break;
      if (v.salida) { v.oculto = false; yo.empezar(v.salida.dx, v.salida.dy, false); v.fase = 'paso'; v.t = 0; } else estado.viaje = null;
      break;
    case 'paso':
      if (!yo.mov) { if (v.salida.puerta) animarPuerta(v.salida.puerta, 'cerrar'); estado.viaje = null; }
      break;
    default:
  }
}

// Carga el mapa nuevo (ya en negro) y te pone en él
async function llegar(v) {
  const d = v.datos, yo = estado.yo;
  try { await cargarMundo(d.mapa); } catch (e) {
    // sin el mapa no hay dónde dibujarte: se recarga la conexión (el servidor te pone en el inicio)
    estado.viaje = null;
    avisar(`No pude cargar ese lugar (${e.message}).`);
    estado.ws?.close();
    return;
  }
  if (estado.viaje !== v) return;
  const mapa = estado.mundo.mapa;
  const wd = d.warp >= 0 ? mapa.warps[d.warp] : null;
  yo.elev = celda(mapa, d.x, d.y) & 15;
  yo.surf = d.surf === true;
  yo.bici = d.bici === true;
  v.oculto = false;
  v.salida = null;
  if (wd?.sale && Math.abs(wd.x - d.x) + Math.abs(wd.y - d.y) === 1) {
    // por una puerta o escalera de casa: apareces en ella y sales caminando al terminar el fundido
    yo.colocar(wd.x, wd.y, d.dir);
    v.salida = { dx: d.x - wd.x, dy: d.y - wd.y, puerta: wd.anim !== undefined ? wd : null };
    if (v.salida.puerta) { animarPuerta(wd, 'abierta'); v.oculto = true; }
  } else yo.colocar(d.x, d.y, d.dir);
  ponerNpcs(d.npcs);
  ponerVecinos(d.npcsVecinos);
  ponerAcertijo(d.acertijo, true);
  ponerCierres(d.cierres);
  yo.giro = 0;
  ponerCartel();
  sonido.musica(temaDe(mapa, estado.historia));
  v.fase = 'llegando';
  v.t = 0;
}

// A quiénes se dibuja: mientras entras por la puerta, los del mapa que dejas (quietos); en el negro, a nadie
function otrosVisibles() {
  const v = estado.viaje;
  if (!v || v.fase === 'llegando' || v.fase === 'paso') return estado.otros.values();
  if (v.fase === 'saliendo' || v.fase === 'cargando') return [];
  return (v.viejos ?? estado.otros).values();
}

// Negro del fundido (0 a 1)
function negrura() {
  if (estado.escena?.fase === 'espera') return Math.max(0, 1 - estado.escena.t / 40); // despiertas
  const v = estado.viaje;
  if (!v) return 0;
  if (v.fase === 'saliendo') return Math.min(1, v.t / FUNDIDO);
  if (v.fase === 'cargando') return 1;
  if (v.fase === 'llegando') return Math.max(0, 1 - v.t / FUNDIDO);
  return 0;
}

// ---------------------------------------------------------------- la escena del despertar
// La primera vez apareces en tu cuarto: se aclara la pantalla, [FAMILIA] sube por la escalera, camina hasta ti y te
// habla (el servidor manda el texto cuando el navegador avisa que llegó); luego vuelve a bajar. Es solo de este
// navegador: los demás no la ven (a [FAMILIA] la encuentras después en la cocina, como siempre).
const dirHacia = (a, b) => {
  const dx = b.x - a.x, dy = b.y - a.y;
  return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 4 : 3) : (dy > 0 ? 1 : 2);
};

// Camino más corto de (sx, sy) a una casilla junto a yo, por donde se puede pisar (o null)
function rutaHasta(mundo, sx, sy, yo) {
  const m = mundo.mapa, clave = (x, y) => y * m.ancho + x;
  const meta = (x, y) => Math.abs(x - yo.x) + Math.abs(y - yo.y) === 1;
  const previo = new Map([[clave(sx, sy), null]]);
  const cola = [[sx, sy]];
  while (cola.length) {
    const [x, y] = cola.shift();
    if (meta(x, y)) {
      const ruta = [];
      for (let k = clave(x, y); k !== clave(sx, sy); k = previo.get(k)) ruta.unshift([k % m.ancho, Math.floor(k / m.ancho)]);
      return ruta;
    }
    for (const [dx, dy] of [[0, 1], [0, -1], [-1, 0], [1, 0]]) {
      const nx = x + dx, ny = y + dy, k = clave(nx, ny);
      if (nx < 0 || ny < 0 || nx >= m.ancho || ny >= m.alto || previo.has(k) || (nx === yo.x && ny === yo.y)) continue;
      if (!puedePisar(m, nx, ny, 0) || npcEn(mundo, nx, ny)) continue;
      previo.set(k, clave(x, y));
      cola.push([nx, ny]);
    }
  }
  return null;
}

function empezarEscena(e) {
  const yo = estado.yo, mundo = estado.mundo;
  const sp = Number.isInteger(e.s) ? estado.hojaNpcs?.sprites[e.s] : null;
  if (e.id === 'camioneta' && e.cine === true && yo && mundo?.mapa.id === '0.9') { // MAMÁ sale en su cinemática
    estado.escena = { fase: 'camioneta', camion: true, cine: true, t: 0, npc: null, ruta: [], camino: [], vio: false };
    return;
  }
  if (e.id === 'camioneta' && yo && sp && mundo?.mapa.id === '0.9') {
    const npc = new Npc({ x: 5, y: 9, e: 0, s: e.s, mov: 'quieto', dir: 1, dirs: [1], textos: [], actor: null }, 900);
    estado.escena = { fase: 'camioneta', camion: true, t: 0, npc, ruta: [[5,10]], camino: [[5,9],[5,10]], vio: false };
    return;
  }
  const esc = mundo?.mapa.warps.find((w) => w?.tipo === 'pisar' || w?.tipo === 'flecha'); // la escalera
  const ruta = yo && sp && esc ? rutaHasta(mundo, esc.x, esc.y, yo) : null;
  if (!ruta) { enviar({ t: 'historia_escena' }); return; } // no se puede caminar: que hable de una vez
  const npc = new Npc({ x: esc.x, y: esc.y, e: 0, s: e.s, mov: 'quieto', dir: 1, dirs: [1], textos: [], actor: null }, 900);
  estado.escena = { fase: 'espera', t: 0, npc, ruta: [...ruta], camino: [[esc.x, esc.y], ...ruta], vio: false };
}

function pasoEscena(n, [x, y]) {
  const dx = x - n.x, dy = y - n.y;
  n.dir = dy > 0 ? 1 : dy < 0 ? 2 : dx < 0 ? 3 : 4;
  if (Math.abs(dx) + Math.abs(dy) === 1) n.empezar(dx, dy, false); else n.colocar(x, y, n.dir);
}

function avanzarEscena() {
  const s = estado.escena, yo = estado.yo, n = s.npc;
  if (!yo) { estado.escena = null; return; }
  if (n?.mov) { n.avanzar(1); return; }
  s.t++;
  if (s.cine) {
    if (s.t === 116) sonido.efecto('puerta');
    if (s.t === 177) enviar({ t: 'historia_escena' });
    if (s.t > 177 + 60 * 5) estado.escena = null; // no llegó la cinemática
    return;
  }
  if (s.fase === 'camioneta') {
    if (s.t === 116) sonido.efecto('puerta');
    if (s.t >= 177) { s.fase = 'sube'; s.t = -24; }
  } else if (s.fase === 'espera') { // despiertas: se aclara la pantalla y suben la escalera
    if (s.t >= 50) { s.fase = 'sube'; s.t = 0; }
  } else if (s.fase === 'sube') {
    if (s.t < 4) return; // un respiro en la escalera
    if (s.ruta.length) { pasoEscena(n, s.ruta.shift()); return; }
    n.dir = dirHacia(n, yo); // llegó: se miran y habla
    yo.dir = dirHacia(yo, n);
    enviar({ t: 'paso', x: yo.x, y: yo.y, dir: yo.dir });
    enviar({ t: 'historia_escena' });
    s.fase = 'habla'; s.t = 0;
  } else if (s.fase === 'habla') { // espera el texto (o un rato) y se va
    if (estado.dialogo || estado.colaDialogos.length) { s.vio = true; s.t = 0; return; }
    if ((s.vio && s.t > 20) || s.t > 240) { s.fase = 'baja'; s.ruta = s.camino.slice(0, -1).reverse(); s.t = 0; }
  } else if (s.ruta.length) pasoEscena(n, s.ruta.shift());
  else estado.escena = null; // bajó la escalera
}

// ---------------------------------------------------------------- las cinemáticas de la ROM
// El servidor manda la escena que toca ('cinematica') y espera a que termine ('cine_fin'). Al terminar se queda todo
// como está hasta que diga qué sigue: otra parte, una pelea, otro mapa o que ya puedes caminar ('cine_cierra').
const ESPERA_CINE = 60 * 5; // cuadros: si no dice nada, se suelta
const numero = (v) => Number.isInteger(v) && Math.abs(v) < 65536;

function cineValida(m) {
  if (!Array.isArray(m.ops) || m.ops.length > 2000 || !m.ops.every((o) => Array.isArray(o) && typeof o[0] === 'string')) return null;
  if (!Array.isArray(m.inicio) || m.inicio.length < 3 || !m.inicio.every(numero) || !dirValida(m.inicio[2])) return null;
  const actores = {};
  for (const [id, a] of Object.entries(m.actores && typeof m.actores === 'object' ? m.actores : {}).slice(0, 64)) {
    if (/^\d{1,3}$/.test(id) && Array.isArray(a) && a.length >= 4 && a.every(numero)) actores[id] = a;
  }
  return { id: String(m.id).slice(0, 60), ops: m.ops, actores, inicio: m.inicio, ocultar: new Set((Array.isArray(m.ocultar) ? m.ocultar : []).filter(Number.isInteger)), sigue: m.sigue === true };
}

// Como los textos de la historia, pero también detrás de la escena anterior ya quieta
function libreParaCine() {
  const yo = estado.yo;
  return yo && (!yo.mov || estado.cine) && !(estado.cine && !estado.cine.fija) && !estado.dialogo && !estado.opciones && !estado.viaje && !ventana.abierta
    && !iniciales.abierta && !estado.visto && !estado.sorpresa && !estado.chatAbierto && estado.fase === 'jugando' && !(yo.pelea > 0)
    && !(estado.escena && !estado.escena.cine);
}

function cerrarCine() {
  if (!estado.cine) return;
  estado.cine = null;
  const yo = estado.yo;
  yo.colocar(yo.x, yo.y, yo.dir);
  if (estado.mundo && !estado.viaje && !ventana.abierta) sonido.musica(temaDe(estado.mundo.mapa, estado.historia));
}

function empezarCine({ m, cierra }) {
  if (cierra) { cerrarCine(); return; }
  const yo = estado.yo, npcs = [], de = { fija: false, t: 0, npcs, ocultar: m.ocultar, clima: null, camion: m.id.startsWith('llegada-villa') };
  teclas.clear();
  toque = 0;
  yo.enMarcha = false;
  yo.seguidor?.guardar(); // tu POKéMON espera en su POKé BALL
  estado.escena = null;
  estado.vuelta = null;
  estado.cine = de;
  const warp = (x, y) => estado.mundo.mapa.warps.find((w) => w && w.x === x && w.y === y);
  de.c = new Cinematica(m, {
    yo,
    crear(id, s, x, y, dir, pk) {
      const n = new Npc({ x, y, e: 0, s: Math.max(0, s), rival: s === -1, mov: 'quieto', dir, dirs: [dir], textos: [], actor: null, ...(pk > 0 ? { pk, animacion: 'marcha' } : {}) }, 1000 + id);
      npcs.push(n);
      return n;
    },
    texto: (t, pregunta) => textoCine(t, pregunta),
    objeto(nombre, n, texto) {
      sonido.fanfarria(370);
      textoCine(texto ?? `¡{JUGADOR} obtuvo ${nombre}${n > 1 ? ` ×${n}` : ''}!`, false);
    },
    efecto: (n) => sonido.se(n),
    fanfarria: (n) => sonido.fanfarria(n),
    musica: (n) => (n === null ? sonido.parar() : sonido.musica(n ?? temaDe(estado.mundo.mapa, estado.historia))),
    grito: (sp) => sonido.grito(sp),
    puerta(x, y, abre) {
      const w = warp(x, y) ?? warp(x, y + 1);
      if (!w) return;
      if (abre && w.son) sonido.efecto(w.son);
      animarPuerta(w, abre ? 'abrir' : 'cerrar');
    },
    clima(nombre) { de.clima = CLIMAS.includes(nombre) || nombre === 'despejado' ? nombre : null; },
    alPaso: alEmpezarPaso,
  });
}

function textoCine(t, pregunta) {
  const texto = t.replaceAll('{HORA}', new Date().toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' }));
  abrirDialogo([texto], null);
  if (estado.dialogo) Object.assign(estado.dialogo, { cine: true, pregunta });
  else estado.cine?.c.seguir(1);
}

function avanzarCine() {
  const s = estado.cine;
  if (s.fija) {
    if (estado.dialogo || estado.viaje || ventana.abierta || estado.yo.pelea > 0 || estado.colaCine.length || estado.colaDialogos.length) s.t = 0;
    else if (++s.t > ESPERA_CINE) cerrarCine();
    return;
  }
  if (!s.c?.tick()) return;
  s.fija = true;
  s.t = 0;
  enviar({ t: 'cine_fin', ...(s.c.no ? { no: true } : {}) });
}

// Lo que va encima de la gente: los globos, el destello, el brillo de las esferas y el fundido
function dibujarCine(c, cx, cy, ahora) {
  const { VW, VH } = estado.cam;
  if (c.orbe) {
    g.fillStyle = `rgba(216, 48, 40, ${(0.22 + 0.12 * Math.sin(ahora / 160)).toFixed(3)})`;
    g.fillRect(0, 0, VW, VH);
  }
  for (const a of c.gente.values()) if (a.gesto && a.seVe) dibujarGesto(a.p, cx, cy, a.gesto);
  if (c.destello) {
    const x = Math.round(c.destello.x * 16) - cx + 8, y = Math.round(c.destello.y * 16) - cy + 8, r = [2, 5, 7, 5, 2][Math.min(4, c.destello.t >> 3)];
    g.fillStyle = '#ffffff';
    g.fillRect(x - r, y, 2 * r + 1, 1);
    g.fillRect(x, y - r, 1, 2 * r + 1);
    g.fillRect(x - 1, y - 1, 3, 3);
  }
  if (c.velo.v > 0) {
    g.fillStyle = c.velo.blanco ? `rgba(255, 255, 255, ${c.velo.v})` : `rgba(0, 0, 0, ${c.velo.v})`;
    g.fillRect(0, 0, VW, VH);
  }
}

// Los globos de los gestos: ¡! ? ♥ × ¡!¡! (8x9 pixeles cada dibujo)
const DIBUJO_GESTO = {
  admiracion: ['...##...', '...##...', '...##...', '...##...', '...##...', '........', '...##...', '...##...'],
  pregunta: ['..####..', '.##..##.', '.....##.', '....##..', '...##...', '........', '...##...', '...##...'],
  corazon: ['........', '.##..##.', '########', '########', '.######.', '..####..', '...##...', '........'],
  equis: ['........', '##....##', '.##..##.', '..####..', '..####..', '.##..##.', '##....##', '........'],
  doble: ['.##..##.', '.##..##.', '.##..##.', '.##..##.', '.##..##.', '........', '.##..##.', '.##..##.'],
};
function dibujarGesto(p, cx, cy, { tipo, t }) {
  const x = Math.round(p.px) - cx + 1, y = Math.round(p.py) - cy - 32 + Math.max(0, 6 - t);
  g.fillStyle = '#202028';
  g.fillRect(x - 1, y - 1, 16, 14);
  g.fillStyle = '#f8f8f8';
  g.fillRect(x, y, 14, 12);
  g.fillStyle = tipo === 'pregunta' ? '#3868c8' : '#d02828';
  (DIBUJO_GESTO[tipo] ?? DIBUJO_GESTO.admiracion).forEach((l, j) => [...l].forEach((q, i) => { if (q === '#') g.fillRect(x + 3 + i, y + 2 + j, 1, 1); }));
}

// ---------------------------------------------------------------- un entrenador te vio
// Sale el ¡! sobre su cabeza, camina hasta ti y te mira; luego sale lo que dice (llega del servidor) y la pelea
function avanzarVisto() {
  const v = estado.visto, n = v.npc, yo = estado.yo;
  if (!yo || !estado.mundo?.npcs.includes(n)) { estado.visto = null; return; }
  if (n.mov || n.cola.length) return; // (sus pasos y giros pendientes los avanza el ciclo de los NPCs)
  v.t++;
  if (v.t < 40) return; // el ¡!
  if (n.tapado !== null) { n.descubrir(); return; } // primero se le cae el disfraz
  if (v.ruta) { // un personaje de la historia: sigue su camino hasta quedar junto a ti, te mira y habla
    if (v.ruta.length) { if (v.t % 2 === 0) pasoEscena(n, v.ruta.shift()); return; }
    n.dir = dirHacia(n, yo);
    yo.dir = dirHacia(yo, n);
    enviar({ t: 'paso', x: yo.x, y: yo.y, dir: yo.dir });
    const r = estado.regreso;
    // si no hay pelea, al terminar de hablar vuelve a su lugar (si hay, empezarCombate lo regresa de golpe)
    if (r?.npc === n && (r.x !== n.x || r.y !== n.y)) estado.vuelta = { npc: n, x: r.x, y: r.y, dir: r.dir, t: 0, hablo: false };
    estado.visto = null;
    return;
  }
  if (v.pasos > 0 && v.t % 2 === 0) { const [dx, dy] = DIRECCIONES[n.dir]; n.empezar(dx, dy, false); v.pasos--; return; }
  if (v.pasos > 0) return;
  yo.dir = OPUESTA[n.dir];
  enviar({ t: 'paso', x: yo.x, y: yo.y, dir: yo.dir });
  estado.visto = null;
}

// El camino que manda el servidor: casillas seguidas desde donde está n (hasta 8)
function rutaValida(n, ruta) {
  if (!Array.isArray(ruta) || ruta.length > 8) return null;
  let x = n.x, y = n.y;
  for (const p of ruta) {
    if (!Array.isArray(p) || !entero(p[0]) || !entero(p[1]) || Math.abs(p[0] - x) + Math.abs(p[1] - y) !== 1) return null;
    [x, y] = p;
  }
  return ruta.map(([a, b]) => [a, b]);
}

// Un personaje de la historia vino a hablarte y no hubo pelea: cuando termina lo que dice, regresa a su lugar
function avanzarVuelta() {
  const v = estado.vuelta, n = v.npc;
  if (!estado.mundo?.npcs.includes(n) || n.saliendo || oculto(n)) { estado.vuelta = null; return; }
  if (estado.dialogo || estado.colaDialogos.length || estado.opciones || iniciales.abierta || ventana.abierta) { v.hablo = true; v.t = 0; return; }
  if (++v.t < (v.hablo ? 20 : 90)) return;
  if (n.mov || n.cola.length) return;
  if (n.x === v.x && n.y === v.y) { n.dir = v.dir; estado.vuelta = null; return; }
  v.ruta ??= caminoA(n, v.x, v.y) ?? [];
  if (!v.ruta.length) { n.colocar(v.x, v.y, v.dir); estado.vuelta = null; return; }
  if (v.t % 2 === 0) pasoEscena(n, v.ruta.shift());
}

// ---------------------------------------------------------------- un personaje se va de la historia
// Cuando alguien deja de verse (terminó su parte) no desaparece de golpe: termina de hablar y se va caminando
// hasta una salida del mapa (una puerta, la orilla) o lejos de ti, y entonces desaparece.
function empezarSalida(n) {
  if (!estado.yo || !estado.mundo || n.saliendo) return;
  n.saliendo = { ruta: [], t: 0, puerta: false };
  n.saliendo.ruta = caminoSalida(n) ?? [];
  if (estado.vuelta?.npc === n) estado.vuelta = null;
}

function avanzarSalidas() {
  for (const n of estado.mundo.npcs) {
    const s = n?.saliendo;
    if (!s) continue;
    if (++s.t > 900 || !estado.historia?.ocultos.has(n.n.actor)) { n.saliendo = null; continue; } // por si algo se atora
    if (estado.dialogo || estado.colaDialogos.length || estado.opciones || ventana.abierta) { s.t = Math.min(s.t, 600); continue; }
    if (n.mov || n.cola.length) continue;
    if (s.ruta.length) { if (s.t % 2 === 0) pasoEscena(n, s.ruta.shift()); continue; }
    if (s.puerta) sonido.efecto('puerta');
    n.saliendo = null; // ya se fue: ahora sí no se ve
  }
}

// Casillas por donde un NPC puede caminar (sin nadie, ni tú), hasta 'max' pasos; meta(x, y, pasos, salida) da una
// nota a cada casilla (null: no sirve) y se va a la de nota más alta
function buscarCamino(n, meta, max) {
  const m = estado.mundo.mapa, yo = estado.yo, clave = (x, y) => y * m.ancho + x;
  const previo = new Map([[clave(n.x, n.y), null]]);
  let capa = [[n.x, n.y]], mejor = null;
  for (let d = 1; d <= max && capa.length; d++) {
    const sig = [];
    for (const [x, y] of capa) {
      for (const [dx, dy] of [[0, 1], [0, -1], [-1, 0], [1, 0]]) {
        const nx = x + dx, ny = y + dy, k = clave(nx, ny);
        if (nx < 0 || ny < 0 || nx >= m.ancho || ny >= m.alto || previo.has(k) || (yo && nx === yo.x && ny === yo.y)) continue;
        const salida = m.warps.some((w) => w && w.x === nx && w.y === ny);
        if ((!puedePisar(m, nx, ny, n.elev ?? 0) && !salida) || npcEn(estado.mundo, nx, ny)) continue;
        previo.set(k, clave(x, y));
        const nota = meta(nx, ny, d, salida);
        if (nota !== null && (!mejor || nota > mejor.nota)) mejor = { k, nota };
        if (!salida) sig.push([nx, ny]);
      }
    }
    capa = sig;
  }
  if (!mejor) return null;
  const ruta = [];
  for (let c = mejor.k; c !== clave(n.x, n.y); c = previo.get(c)) ruta.unshift([c % m.ancho, Math.floor(c / m.ancho)]);
  return ruta;
}

const caminoA = (n, x, y) => buscarCamino(n, (a, b, d) => (a === x && b === y ? 100 - d : null), 16);

// Para irse: una puerta o salida cerca (lo mejor), si no la orilla del mapa, si no lo más lejos de ti
function caminoSalida(n) {
  const m = estado.mundo.mapa, yo = estado.yo;
  const ruta = buscarCamino(n, (x, y, d, salida) => {
    if (salida) return 1000 - d;
    if (x === 0 || y === 0 || x === m.ancho - 1 || y === m.alto - 1) return 500 - d;
    return d >= 4 ? Math.abs(x - yo.x) + Math.abs(y - yo.y) : null;
  }, 14);
  if (!ruta?.length) return null;
  const [fx, fy] = ruta.at(-1);
  n.saliendo.puerta = m.warps.some((w) => w && w.x === fx && w.y === fy);
  return ruta;
}

// Empieza una pelea tuya (o una que miras): se cierra lo que haya abierto y sale la ventana de combate
function empezarCombate(m) {
  estado.sorpresa = null;
  if (estado.regreso) { const r = estado.regreso; r.npc.colocar(r.x, r.y, r.dir); estado.regreso = null; }
  estado.visto = null;
  estado.vuelta = null;
  cerrarChat();
  document.activeElement?.blur();
  cerrarReto();
  teclas.clear();
  cerrarReto();
  ventana.abrir(m);
  ventanas.mostrar($('combate'));
  toque = 0;
  espectaculo.enPelea(m); // si es del torneo del Coliseo: su ronda, su ring y las gradas
}

// ---------------------------------------------------------------- un Pokémon salvaje en la hierba
// Terminas el paso, sale el ¡! sobre tu cabeza y entonces empieza la pelea (con lo que haya llegado mientras)
const SORPRESA = 36; // cuadros que dura el ¡!
function avanzarSorpresa() {
  const s = estado.sorpresa;
  if (estado.yo?.mov) return;
  if (s.t === 0) sonido.efecto('admiracion');
  if (++s.t < SORPRESA) return;
  empezarCombate(s.m);
  for (const m of s.cola) recibir(m);
}

// El globo con el ¡! sobre alguien (como el del juego); t: cuadros que lleva (sube al salir)
function dibujarAdmiracion(p, cx, cy, t) {
  const x = Math.round(p.px) - cx + 3, y = Math.round(p.py) - cy - 30 + Math.max(0, 6 - t);
  g.fillStyle = '#202028';
  g.fillRect(x - 1, y - 1, 12, 14);
  g.fillStyle = '#f8f8f8';
  g.fillRect(x, y, 10, 12);
  g.fillStyle = '#d02828';
  g.fillRect(x + 4, y + 2, 2, 6);
  g.fillRect(x + 4, y + 9, 2, 2);
}

// Con quién toca hablar o pelear en la historia (el servidor lo dice con el objetivo): una ¡! dorada que sube y baja
// sobre su cabeza (distinta del globo rojo de cuando alguien te ve); si está en este mapa pero fuera de la pantalla,
// una flecha dorada en el borde que apunta hacia donde está
function dibujarMarcas(lista, lejos, cx, cy, ahora) {
  const h = estado.historia;
  if (!h?.activa || !(h.marcados?.size || h.claves?.size || h.lugares?.length) || estado.viaje || estado.escena || estado.cine || estado.dialogo || estado.opciones) return;
  const { VW, VH } = estado.cam;
  const sube = Math.floor(ahora / 400) % 2;
  const es = (n) => (n.actor && h.marcados.has(n.actor)) || (n.ruta && h.claves.has(n.ruta)) || (n.clave && h.claves.has(n.clave));
  const toca = (n) => Boolean(n?.n && es(n.n) && !n.quitado && !n.saliendo && n !== estado.visto?.npc);
  const aqui = (h.lugares ?? []).filter((l) => l[0] === estado.mundo.mapa.id).map(([, x, y]) => ({ px: x * 16, py: y * 16 + 16, lugar: true }));
  for (const p of [...lista, ...aqui]) {
    if (!p.lugar && !toca(p)) continue;
    const v = lejos.get(p);
    const x = Math.round(p.px) - cx + (v ? v.ox : 0), y = Math.round(p.py) - cy + (v ? v.oy : 0);
    if (x > -16 && y > -16 && x < VW && y < VH + 16) { pintarMarca(x + 5, y - 32 - sube * 2); continue; }
    if (v) continue; // los de los mapas de al lado solo si se ven
    // fuera de la pantalla: la flecha en el borde, en la línea entre el centro y él
    const dx = x + 8 - VW / 2, dy = y + 8 - VH / 2;
    const horizontal = Math.abs(dx) / (VW / 2) >= Math.abs(dy) / (VH / 2);
    const k = horizontal ? (VW / 2 - 6) / Math.abs(dx) : (VH / 2 - 6) / Math.abs(dy);
    const px = Math.round(Math.min(VW - 12, Math.max(12, VW / 2 + dx * k)));
    const py = Math.round(Math.min(VH - 12, Math.max(12, VH / 2 + dy * k)));
    const dir = horizontal ? (dx > 0 ? 4 : 3) : (dy > 0 ? 1 : 2);
    const [ex, ey] = DIRECCIONES[dir];
    pintarFlecha(horizontal ? (dx > 0 ? VW - 4 : 3) + ex * sube : px, horizontal ? py : (dy > 0 ? VH - 4 : 3) + ey * sube, dir);
  }
}

// La ¡! dorada (6x14) con su borde oscuro
function pintarMarca(x, y) {
  g.fillStyle = '#202028';
  g.fillRect(x, y, 6, 9);
  g.fillRect(x, y + 10, 6, 4);
  g.fillStyle = '#f8c838';
  g.fillRect(x + 1, y + 1, 4, 5);
  g.fillRect(x + 2, y + 6, 2, 2);
  g.fillRect(x + 1, y + 11, 4, 2);
  g.fillStyle = '#fff4b0';
  g.fillRect(x + 1, y + 1, 1, 4);
}

// Una flecha dorada con borde que apunta hacia dir (1 abajo, 2 arriba, 3 izquierda, 4 derecha); (x, y) es la punta
function pintarFlecha(x, y, dir) {
  const capa = (filas, color, atras) => {
    g.fillStyle = color;
    for (let i = 0; i < filas; i++) {
      const ancho = 1 + 2 * i, d = i + atras;
      if (dir === 1) g.fillRect(x - i, y - d, ancho, 1);
      else if (dir === 2) g.fillRect(x - i, y + d, ancho, 1);
      else if (dir === 3) g.fillRect(x + d, y - i, 1, ancho);
      else g.fillRect(x - d, y - i, 1, ancho);
    }
  };
  capa(8, '#202028', 0);
  capa(5, '#f8c838', 2);
}

// ---------------------------------------------------------------- lógica (60 veces por segundo)

// El suelo que te lleva (hielo, flechas, corrientes): { dir, giro } del paso que toca, o null si te mueves tú
function empujeMio(yo) {
  const { mapa } = estado.mundo;
  if (!mapa.empujeMap?.size) return null;
  const e = empujon(mapa, yo, estado.mo, (x, y) => npcEn(estado.mundo, x, y), (x, y, dir) => {
    const c = cruce(mapa, x, y), otro = c && estado.mundos.get(c.a);
    return Boolean(otro && pasoPosible(otro.mapa, c.x, c.y, c.x, c.y, dir, { elev: yo.elev, surf: yo.surf }, estado.mo) && !npcEn(otro, c.x, c.y));
  });
  if (!e) return null;
  // si el servidor no te deja (algo estorba y aquí no se ve), no se insiste sin parar desde la misma casilla
  const k = `${mapa.id}:${yo.x},${yo.y}:${e.dir}`, t = estado.terco;
  if (t?.k !== k) { estado.terco = { k, n: 1, hasta: 0 }; return e; }
  if (performance.now() < t.hasta) return null;
  if (++t.n > 4) { t.n = 0; t.hasta = performance.now() + 3000; }
  return e;
}

// empuje: el paso te lo hace dar el suelo (lo que devolvió empujeMio)
function intentarPaso(yo, dir, empuje = null) {
  const mapa = estado.mundo.mapa;
  const [dx, dy] = DIRECCIONES[dir];
  const tx = yo.x + dx, ty = yo.y + dy;
  const salida = viajesActivos() && !empuje ? salidaHacia(mapa, yo.x, yo.y, yo.elev, dir) : null;
  if (salida) {
    if (!estaCerrado(yo, dir, 'warps', salida.i)) empezarViaje({ tipo: salida.tipo, dir, warp: mapa.warps[salida.i] });
    return;
  }
  if (celda(mapa, tx, ty) === null && estado.info?.rutas && cruzarBorde(yo, dir, tx, ty, empuje)) return;
  // las mismas reglas que el servidor: SURF y CASCADA (si puedes usarlas) y los bordillos que se saltan
  const r = pasoPosible(mapa, yo.x, yo.y, tx, ty, dir, { elev: yo.elev, surf: yo.surf }, estado.mo);
  if (r && !empuje) { // una escalera o una cueva a la que todavía no toca entrar
    const w = warpEn(mapa, r.x, r.y, r.elev, (q) => q.tipo === 'pisar');
    if (w >= 0 && estaCerrado(yo, dir, 'warps', w)) return;
  }
  const giratoria = r && giroAlEntrar(mapa, r.x, r.y, dir); // una puerta giratoria: gira o no te deja pasar
  if (r && !giratoria?.choca && !npcEn(estado.mundo, r.x, r.y)) {
    const correr = corriendo() && mapa.correr !== false && !r.salto && !yo.bici; // dentro de los edificios no se corre; en el agua sí
    if (giratoria) { estado.mundo.acertijo?.girar(giratoria.i, giratoria.orientacion); sonido.efecto('giratoria'); }
    yo.dir = dir;
    yo.elev = r.elev;
    yo.surf = r.surf;
    yo.bici = biciTras(mapa, r.x, r.y, yo.bici, r.surf, estado.mo.bici);
    yo.giro = empuje?.giro ?? 0;
    yo.empezar(dx, dy, correr, r.salto, empuje ? (empuje.giro ? 2 : 1) : 0);
    yo.enMarcha = true;
    enviar({ t: 'paso', x: tx, y: ty, dir, correr });
    return;
  }
  yo.enMarcha = false;
  if (dir !== yo.dir) { yo.dir = dir; enviar({ t: 'paso', x: yo.x, y: yo.y, dir }); }
  const roca = !yo.surf && estado.mundo.fuerza ? estado.mundo.npcs.find((n) => n && n.n.mo === 'fuerza' && n.x === tx && n.y === ty && !oculto(n)) : null;
  if (roca) { // con FUERZA, una casilla por empujón
    if (roca.mov || roca.cola.length || performance.now() < (estado.empujeHasta ?? 0)) return;
    estado.empujeHasta = performance.now() + 450;
    enviar({ t: 'empujar', dir });
    return;
  }
  sonido.efecto('choque'); // se repite mientras sigas empujando, como en el juego
  // agua, cascada o paso de BICI que todavía no puedes usar: el servidor dice qué te falta
  if ((esAgua(mapa, tx, ty) || esCascada(mapa, tx, ty) || (pideBici(mapa, tx, ty, dir) && !estado.mo.bici)) && performance.now() > (estado.avisoAgua ?? 0)) {
    estado.avisoAgua = performance.now() + 3000;
    enviar({ t: 'agua' });
  }
  if (esPuerta(mapa, tx, ty) && !estado.aviso) {
    avisar(!viajesActivos() ? 'Este servidor es de una versión vieja: reinícialo para entrar a los edificios.'
      : dir === 2 ? 'Esta puerta no lleva a ningún lado todavía.' : 'La puerta se abre desde abajo.');
  }
}

// Un paso fuera del borde: si ahí sigue la ruta de al lado (ya cargada), pasas a ella sin fundido, como en el juego.
// El cambio de mapa se hace al empezar el paso: la imagen del otro mapa también tiene dibujado este alrededor.
function cruzarBorde(yo, dir, tx, ty, empuje = null) {
  const mapa = estado.mundo.mapa;
  const c = cruce(mapa, tx, ty);
  if (!c) return false;
  if (estaCerrado(yo, dir, 'bordes', c.a)) return true;
  const otro = estado.mundos.get(c.a);
  if (!otro) { obtenerMundo(c.a).catch(() => {}); return false; } // todavía cargando: por ahora es una pared
  const r = pasoPosible(otro.mapa, c.x, c.y, c.x, c.y, dir, { elev: yo.elev, surf: yo.surf }, estado.mo);
  if (!r || r.salto || npcEn(otro, c.x, c.y)) return false;
  const [dx, dy] = DIRECCIONES[dir];
  const correr = corriendo() && mapa.correr !== false;
  enviar({ t: 'paso', x: tx, y: ty, dir, correr });
  const antes = mapa;
  ponerMundo(otro, true); // la gente de los dos lados se sigue viendo (mundosVecinos)
  estado.otros.clear(); // los de aquí llegan con 'cruce'
  yo.colocar(c.x - dx, c.y - dy, dir, true); // (tu POKéMON viene detrás, también en el mapa de al lado)
  const e = celda(otro.mapa, c.x, c.y) & 15;
  if (r.surf) yo.elev = 1; else if (e !== 0 && e !== 15) yo.elev = e;
  yo.surf = r.surf;
  yo.bici = biciTras(otro.mapa, c.x, c.y, yo.bici, r.surf, estado.mo.bici);
  yo.giro = 0;
  yo.empezar(dx, dy, correr, false, empuje ? 1 : 0);
  yo.enMarcha = true;
  if (otro.mapa.nombre !== antes.nombre) ponerCartel();
  if (temaDe(otro.mapa, estado.historia) !== temaDe(antes, estado.historia)) sonido.musica(temaDe(otro.mapa, estado.historia));
  return true;
}

// ---------------------------------------------------------------- hablar y leer carteles

// Botón A: hablar con quien tienes enfrente (o detrás del mostrador) o leer el cartel que miras
function hablar() {
  const yo = estado.yo;
  if (!yo || !estado.mundo || yo.mov || estado.viaje || estado.cine || estado.chatAbierto || yo.pelea > 0) return;
  const mapa = estado.mundo.mapa;
  const [tx, ty] = casillaDeEnfrente(mapa, yo.x, yo.y, yo.dir);
  // en la misma casilla puede haber dos (el agua del remolino y quien te cruza): contesta el de la historia
  const aqui = estado.mundo.npcs.filter((o) => o && o.x === tx && o.y === ty && !o.mov && !oculto(o)), n = aqui.find((o) => o.n.actor) ?? aqui[0];
  if (n?.n.actor || n?.n.tienda || n?.n.enfermera || n?.n.ruta || n?.n.mo || n?.n.transporte || n?.n.coliseo || n?.n.da || mapa.acertijo?.hablan?.includes(n?.n.i) || (n && (esDelCasino(mapa.id, n.n.i) || atiendeConcurso(mapa.id, n.n.i)))) { // historia, tienda, Centro, entrenador, MO, transporte o el Coliseo: lo decide el servidor
    n.cola.length = 0;
    n.dir = OPUESTA[yo.dir];
    n.quietoHasta = performance.now() + 6000;
    if (n.n.grito) sonido.grito(n.n.pk);
    enviar({ t: 'hablar', i: n.i });
    return;
  }
  if (n && n.n.textos.length) {
    n.cola.length = 0;
    n.dir = OPUESTA[yo.dir];
    n.quietoHasta = performance.now() + 6000;
    if (n.n.grito) sonido.grito(n.n.pk);
    enviar({ t: 'hablar', i: n.i });
    abrirDialogo(n.n.textos, n);
    return;
  }
  if (!n && cosaEn(estado.mundo, tx, ty)) { enviar({ t: 'buscar' }); return; } // una Poké Ball o un árbol de bayas
  const [dx, dy] = DIRECCIONES[yo.dir];
  if (mapa.id === '1.1' && estado.historia?.activa && yo.x === 5 && yo.y === 2 && yo.dir === 2) {
    enviar({ t: 'historia_reloj' });
    return;
  }
  // la puerta de una sala de PETALIA, un bote de CARMÍN...: contesta el servidor
  if (!n && (mapa.acertijo?.mira ?? mapa.acertijo?.salas?.map((s) => s.en))?.some(([x, y]) => x === tx && y === ty)) { enviar({ t: 'buscar' }); return; }
  if (!n && (licuadoraEn(mapa.id, yo.x + dx, yo.y + dy) || marcoEn(mapa.id, yo.x + dx, yo.y + dy) >= 0)) { enviar({ t: 'buscar' }); return; } // la LICUABAYAS y los cuadros del museo
  const c = mapa.carteles.find((k) => k.x === yo.x + dx && k.y === yo.y + dy && (k.dir === 0 || k.dir === yo.dir)
    && (k.e === 0 || k.e === yo.elev || yo.elev === 0));
  if (c && maquinaDe(mapa, yo.x, yo.y, yo.dir)) { enviar({ t: 'casino', accion: 'maquina' }); return; } // una máquina del CASINO
  if (c && c.textos.length) abrirDialogo(c.textos, null);
  else if (!n && (estado.hallazgos || seBucea() || mapa.acertijo?.aqui?.some(([x, y]) => x === yo.x && y === yo.y))) enviar({ t: 'buscar' }); // ¿habrá algo escondido?
}

function pantallasMias(textos, braille = false) {
  const medir = s => fuente.listo ? fuente.ancho(s) : [...s].length * 8;
  return pantallasDe(textos, {
    jugador: estado.yo?.nombre ?? '', rival: rivalEsBruno(estado.yo?.personaje) ? 'BRUNO' : 'AURA',
    ancho: Math.min(DIALOGO.ancho, estado.cam.VW - 4) - 24,
    medir: braille ? s => Math.max(medir(s), [...s].length * ANCHO_BRAILLE) : medir,
  });
}

function abrirDialogo(textos, npc, braille = false) {
  const pantallas = pantallasMias(textos, braille);
  if (!pantallas.length) return;
  teclas.clear();
  toque = 0;
  estado.dialogo = { pantallas, i: 0, letras: pantallas[0].ya, npc };
}

// «¡PUP encontró una POCIÓN!»: la fanfarria suena cuando sale ese texto
function tocarFanfarria() { const d = estado.dialogo; if (d?.fan && d.fan[0] === d.i) sonido.fanfarria(d.fan[1]); }

function seguirDialogo() {
  const d = estado.dialogo;
  const p = d.pantallas[d.i];
  const total = p.lineas.reduce((a, l) => a + [...l].length, 0);
  if (d.letras < total) { d.letras = total; return; } // A mientras escribe: se ve todo de golpe
  if (d.puntos === d.i) { d.puntos++; sonido.efecto('seleccion'); return; }
  sonido.efecto('seleccion'); // pasar de texto suena (SE_SELECT, como TextPrinterWait del juego)
  // al final del texto del profesor: la pantalla de iniciales de Quetzal (sin ella, el menú con los tres de Mayab)
  if (d.i + 1 >= d.pantallas.length && d.servidor?.iniciales?.length && iniciales.disponible) {
    menus.cargarDatos().catch(() => {}); // los nombres de los Pokémon
    if (iniciales.abrir(d.servidor.iniciales, (sp) => (menus.datos ? menus.nombreEspecie(sp) : ''))) { estado.dialogo = null; teclas.clear(); return; }
  }
  if (d.cine && d.i + 1 >= d.pantallas.length) { // lo que dicen en una cinemática
    if (d.pregunta) { estado.opciones = { lista: ['SÍ', 'NO'], i: 0, cine: true }; return; }
    estado.dialogo = null;
    estado.cine?.c.seguir(1);
    return;
  }
  // al final de un diálogo de la historia con opciones, el texto se queda y sale el menú
  if (d.i + 1 >= d.pantallas.length && d.servidor?.opciones.length) { estado.opciones = { lista: d.servidor.opciones, i: 0 }; return; }
  if (++d.i >= d.pantallas.length) {
    estado.dialogo = null;
    if (d.npc) d.npc.quietoHasta = performance.now() + 1500;
    if (d.servidor?.seguir) enviar({ t: 'historia_seguir' }); // cerraste el texto: ahora sí (la pelea, por ejemplo)
    if (d.servidor?.panel) menus.abrir(d.servidor.panel); // la ventana del torneo (la RECEPCIONISTA del Coliseo)
    return;
  }
  d.letras = d.pantallas[d.i].ya;
  tocarFanfarria();
}

function tick() {
  const yo = estado.yo;
  if (!yo || !estado.mundo) return;

  efectos.avanzar(1);
  estado.mundo.acertijo?.avanzar();
  if (estado.viaje) avanzarViaje();
  if (estado.escena) avanzarEscena();
  if (estado.visto) avanzarVisto();
  if (estado.vuelta) avanzarVuelta();
  avanzarSalidas();
  if (estado.sorpresa) avanzarSorpresa();
  if (estado.cine) avanzarCine();
  const cine = estado.colaCine[0], texto = estado.colaDialogos[0]; // en el orden en que llegaron
  if (cine && !(texto && texto.orden < cine.orden)) { if (libreParaCine()) empezarCine(estado.colaCine.shift()); }
  else if (texto && libreParaHistoria()) abrirDialogoServidor(estado.colaDialogos.shift());
  else if (evolucion.cola.length && libreParaHistoria()) { teclas.clear(); evolucion.siguiente(); }
  if (yo.mov && !estado.cine && yo.avanzar(1) && !estado.viaje && viajesActivos()
    && warpEn(estado.mundo.mapa, yo.x, yo.y, yo.elev, (w) => w.tipo === 'pisar') >= 0) {
    empezarViaje({ tipo: 'pisar' }); // terminaste el paso sobre una escalera: el servidor ya te está mandando
  }
  if (!yo.mov && !estado.cine) {
    const quieto = estado.viaje || estado.dialogo || estado.chatAbierto || estado.fase !== 'jugando'
      || peleando() || yo.pelea > 0
      || iniciales.abierta || evolucion.abierta || (estado.escena && estado.escena.fase !== 'baja') || estado.visto || estado.sorpresa;
    const empuje = quieto ? null : empujeMio(yo), dir = quieto || empuje ? 0 : direccionPulsada();
    if (empuje) { yo.espera = 0; intentarPaso(yo, empuje.dir, empuje); }
    else if (!dir) { yo.espera = 0; yo.enMarcha = false; }
    else if (dir !== yo.dir && !yo.enMarcha) {
      // tocar una dirección solo gira; si la mantienes, empieza a caminar
      yo.dir = dir;
      yo.espera = 7;
      enviar({ t: 'paso', x: yo.x, y: yo.y, dir });
    } else if (yo.espera > 0 && teclas.size) yo.espera--;
    else intentarPaso(yo, dir);
    toque = 0;
  }

  if (estado.reto && performance.now() > estado.reto.hasta) cerrarReto();
  for (const o of estado.otros.values()) {
    if (o.cola.length > 8) { // muy atrasado: saltar al último lugar conocido
      const ult = o.cola.filter((s) => !s.giro).pop();
      const dir = o.cola[o.cola.length - 1].dir;
      o.cola.length = 0;
      if (ult) o.colocar(ult.x, ult.y, dir); else o.dir = dir;
    }
    if (!o.mov && o.cola.length) {
      const s = o.cola.shift();
      if (s.giro) o.dir = s.dir;
      else {
        const dx = s.x - o.x, dy = s.y - o.y;
        o.dir = s.dir;
        o.surf = s.surf === true;
        o.elev = s.elev ?? (celda(estado.mundo.mapa, s.x, s.y) & 15);
        if (s.bici !== undefined) o.bici = s.bici;
        if (Math.abs(dx) + Math.abs(dy) === 1) o.empezar(dx, dy, s.correr, false, s.desliza);
        else if (s.salto && Math.abs(dx) + Math.abs(dy) === 2 && (!dx || !dy)) o.empezar(Math.sign(dx), Math.sign(dy), false, true);
        else o.colocar(s.x, s.y, s.dir);
      }
    }
    if (o.mov) o.avanzar(o.cola.length > 1 ? 2 : 1);
    if (!o.mov && !o.cola.length) {
      if (o.cerrarTras) { animarPuerta(o.cerrarTras, 'cerrar'); o.cerrarTras = null; }
      if (o.seVa) estado.otros.delete(o.id); // entró por la puerta o subió la escalera
    }
  }
  for (const [k, a] of estado.animPuertas) if (++a.t >= a.seq.length * CUADRO_PUERTA && !a.quedar) estado.animPuertas.delete(k);
  const ahora = performance.now();
  // la gente de tu mapa y la de los mapas pegados (se ve desde el borde)
  for (const n of [estado.mundo, ...mundosVecinos().map((v) => v.mundo)].flatMap((w) => w.npcs)) {
    if (!n) continue;
    if (n.cola.length > 8) { // muy atrasado: saltar al último lugar conocido
      const ult = n.cola.filter((s) => !s.giro).pop(), dir = n.cola[n.cola.length - 1].dir;
      n.cola.length = 0;
      if (ult) n.colocar(ult.x, ult.y, dir); else n.dir = dir;
    }
    if (!n.mov && n.cola.length) {
      const s = n.cola.shift();
      if (s.giro) n.dir = s.dir;
      else {
        const dx = s.x - n.x, dy = s.y - n.y;
        n.dir = s.dir;
        if (Math.abs(dx) + Math.abs(dy) === 1) n.empezar(dx, dy, false); else n.colocar(s.x, s.y, s.dir);
      }
    }
    if (n.tapado === -1 && estado.dialogo?.npc === n) n.descubrir();
    if (n.tapado >= 0 && n.tapado !== null && ++n.tapado > DESCUBRIR) n.tapado = null;
    if (n.mov) n.avanzar(n.cola.length > 1 ? 2 : 1);
    else if (!estado.dialogo || estado.dialogo.npc !== n) n.tick(ahora);
  }
  if (estado.dialogo) estado.dialogo.letras += 1; // una letra por cuadro (velocidad rápida del juego)
}

// ---------------------------------------------------------------- dibujo

// Escalas posibles para un lienzo de W x H pixeles reales:
// - max: la vista nunca es más chica que la pantalla del GBA;
// - min: ni más grande que lo dibujado alrededor del mapa (margen de las imágenes), para no ver negro;
// - base: la de siempre, unas 17 casillas de alto; el zoom guardado se suma a esta.
function escalas(W, H) {
  const dibujado = 2 * (estado.mundo?.mapa.margen ?? 8) * 16 + 16;
  const max = Math.max(1, Math.floor(Math.min(W / ANCHO, H / ALTO)));
  const min = Math.min(max, Math.max(1, Math.ceil(Math.max(W, H) / dibujado)));
  const base = Math.max(1, Math.round(H / (estado.mundo?.mapa.id === '91.0' ? 445 : ALTO_IDEAL)));
  return { min, max, base, S: Math.max(min, Math.min(max, base + estado.zoom)) };
}

function ajustar() {
  const dpr = window.devicePixelRatio || 1;
  const caja = $('pantalla').getBoundingClientRect();
  const W = Math.max(1, Math.round(caja.width * dpr)), H = Math.max(1, Math.round(caja.height * dpr));
  estado.U = Math.max(2.5 * dpr, Math.min(W, H * 1.5) / 520);
  // las ventanas de la página se miden en pixeles del juego: cada uno ocupa K pixeles enteros de la pantalla
  // (--u en estilo.css son esos K en pixeles de CSS), así las letras del juego no salen borrosas
  const K = Math.max(Math.ceil(1.5 * dpr), Math.floor(Math.min(caja.width / 640, caja.height / 360) * dpr + 0.01));
  if (K !== estado.K) {
    estado.K = K;
    document.documentElement.style.setProperty('--u', String(K / dpr));
  }
  const u = K / dpr;
  // ventana de combate: la pantalla del juego (240x160) al múltiplo entero más grande que quepa con su
  // título y su ayuda de dos renglones (unos 56 pixeles del juego) y el borde de la ventana (2)
  const k = Math.max(1, Math.floor(Math.min(((caja.width * 0.96 - 2 * u) * dpr) / ANCHO, ((caja.height * 0.98 - 56 * u) * dpr) / ALTO)));
  const anchoCombate = `${((k * ANCHO) / dpr + 2 * u).toFixed(2)}px`;
  if (anchoCombate !== estado.anchoCombate) {
    estado.anchoCombate = anchoCombate;
    $('pantalla').style.setProperty('--ancho-combate', anchoCombate);
  }
  const enIsla = estado.mundo?.mapa.id === '91.0' && estado.yo && form.hidden;
  const torneo = menus.paneles.get('coliseo');
  const panelIsla = enIsla && torneo && !torneo.hidden && !torneo.hasAttribute('data-mini') && !torneo.style.left && caja.width > 740;
  if (estado.yo?.mov || menus.abierto || estado.dialogo || ventana.abierta || estado.chatAbierto) isla.inicio = null;
  const llegada = enIsla && isla.inicio !== null && performance.now() - isla.inicio < 3300;
  const panorama = Boolean(panelIsla || llegada);
  const libre = panelIsla ? Math.round((torneo.getBoundingClientRect().left-caja.left)*dpr) : W;
  const S = panorama ? Math.max(libre/1620, H/1440, Math.min(libre/840,H/736)) : escalas(W,H).S;
  const cambio = estado.panorama !== panorama || estado.libre !== libre;
  estado.panorama = panorama;
  estado.libre = libre;
  $('pantalla').classList.toggle('vista-isla', panorama);
  if (!cambio && S === estado.S && lienzo.width === W && lienzo.height === H) return;
  // El mando sustituye a la ayuda de teclado. Reserva solo la cabecera en el celular.
  $('pantalla').style.setProperty('--combate-tactil', Math.max(160, (caja.height * .98 - 52) * ANCHO / ALTO) + 'px');
  estado.S = S;
  lienzo.width = W;
  lienzo.height = H;
  // se ve todo lo que cabe; tu casilla queda en el centro, como en el juego (112, 72 en 240x160)
  const VW = Math.ceil((panorama ? libre : W) / S), VH = Math.ceil(H / S);
  pantalla.width = VW;
  pantalla.height = VH;
  estado.cam = {
    VW, VH, x: Math.floor((VW - 16) / 2), y: Math.floor((VH - 16) / 2),
    ox: Math.floor((libre - VW * S) / 2), oy: Math.floor((H - VH * S) / 2),
  };
}

function cambiarZoom(d) {
  const e = escalas(lienzo.width, lienzo.height);
  const S = Math.max(e.min, Math.min(e.max, estado.S + d));
  estado.zoom = S - e.base;
  try { localStorage.setItem(CLAVE_ZOOM, String(estado.zoom)); } catch { /* sin almacenamiento */ }
  estado.aviso = null;
  if (S === estado.S) { avisar(d > 0 ? 'Ya está lo más cerca posible.' : 'Ya se ve todo lo que hay alrededor.'); return; }
  ajustar();
  avisar(`Ves ${Math.floor(estado.cam.VW / 16)} × ${Math.floor(estado.cam.VH / 16)} casillas (+ y − para cambiarlo)`);
}

// NPC: su sprite de datos/npcs.png, centrado en su casilla y con los pies abajo (los hay de 16x16 hasta 64x64, y los barcos)
// Los iconos de los Pokémon (datos/combate/iconos.png, 32 por fila de 32x32): para los Pokémon de la historia que la ROM
// no trae caminando; se carga la primera vez que hace falta
const iconosPk = { img: null, pidiendo: false };
// Los actores regionales usan los cuadros del seguidor, con el icono como reserva.
function dibujarEvento(n, cx, cy) {
  const img = hojasSeguidores.imagen(n.n.pk, n.n.shiny);
  if (!img) return false;
  const w = Math.floor(img.width / CUADROS_SEGUIDOR), h = img.height;
  const x = Math.round(n.px) + 8 - cx, y = Math.round(n.py) + 16 - cy;
  if (x < -w || y < -h || x > estado.cam.VW + w || y > estado.cam.VH + h) return true;
  const t = performance.now(), a = n.n.animacion, ciclo = t % 1800;
  let dx = 0, dy = 0;
  if (a === 'salto') dy = Math.min(0, -9 * Math.sin(ciclo / 900 * Math.PI));
  if (a === 'flotar' || a === 'volar') dy = (a === 'volar' ? -16 : -6) + 4*Math.sin(t/240);
  if (a === 'temblar' && ciclo < 650) dx = 2*Math.sin(t/40);
  if (a === 'dormir') dy = Math.sin(t/330);
  g.save();
  g.fillStyle = 'rgba(16,24,40,.28)';
  g.beginPath();
  g.ellipse(x,y-2,w/4,3,0,0,Math.PI*2);
  g.fill();
  const f = a === 'dormir' || (a === 'quieto' && !n.mov) ? 0 : Math.floor(t / (a === 'volar' ? 110 : 260)) % 2;
  // los que caminan (o están parados) miran a su lado: cuadros 0/1 abajo, 2/3 de lado (a la derecha, en espejo) y 4/5 arriba
  const lado = a === 'marcha' || a === 'quieto' ? n.dir : 1;
  if (lado === 4) { g.translate(2*x,0); g.scale(-1,1); }
  g.drawImage(img,(f + (lado === 2 ? 4 : lado > 2 ? 2 : 0))*w,0,w,h,x-w/2+Math.round(dx),y-h+Math.round(dy),w,h);
  if (a === 'destello' || a === 'volar' || n.n.shiny) {
    g.fillStyle = '#fff89c';
    for (let i = 0; i < 3; i++) {
      const u = ((t + 450*i) % 1350)/1350;
      const bx = x + Math.round(Math.sin(i*2+1)*14), by = y - Math.round(6 + 28*u - dy);
      const r = Math.round(2*Math.sin(u*Math.PI));
      g.fillRect(bx-r,by,2*r+1,1);
      g.fillRect(bx,by-r,1,2*r+1);
    }
  }
  g.restore();
  return true;
}

function dibujarPkNpc(n, cx, cy) {
  if (n.n.animacion && dibujarEvento(n,cx,cy)) return;
  if (!iconosPk.img) {
    if (!iconosPk.pidiendo) { iconosPk.pidiendo = true; cargarImagen('/datos/combate/iconos.png').then((i) => { iconosPk.img = i; }).catch(() => {}); }
    return;
  }
  const ahora = performance.now(), sp = n.n.pk, sx = (sp % 32) * 32, sy = Math.floor(sp / 32) * 32;
  if (sy + 32 > iconosPk.img.height) return;
  const flota = Math.round(Math.sin(ahora / 420 + n.i) * 1.5) - (n.n.cadena ? 0 : 1); // respira (los libres flotan un poco)
  const x = Math.round(n.px) + 8 - 16 - cx, y = Math.round(n.py) + 16 - 32 - cy + flota;
  if (x < -32 || y < -32 || x > estado.cam.VW || y > estado.cam.VH) return;
  g.globalAlpha = 0.35;
  g.fillStyle = '#000';
  g.beginPath(); g.ellipse(x + 16, Math.round(n.py) + 14 - cy, 7, 2.5, 0, 0, Math.PI * 2); g.fill(); // su sombra
  g.globalAlpha = 1;
  if (n.dir === 4) { g.save(); g.scale(-1, 1); g.drawImage(iconosPk.img, sx, sy, 32, 32, -x - 32, y, 32, 32); g.restore(); }
  else g.drawImage(iconosPk.img, sx, sy, 32, 32, x, y, 32, 32);
  if (n.n.cadena) dibujarCadena(x + 16, Math.round(n.py) + 15 - cy, ahora);
}
// Los grilletes: dos eslabones a los lados que brillan de vez en cuando (el GRILLETE DE RESONANCIA)
function dibujarCadena(x, y, ahora) {
  const brillo = (Math.sin(ahora / 260) + 1) / 2;
  g.fillStyle = '#585868';
  for (const lado of [-1, 1]) for (let k = 0; k < 3; k++) {
    const ex = x + lado * (8 + k * 4), ey = y - 1 + (k % 2);
    g.fillRect(ex - 1, ey - 1, 3, 1); g.fillRect(ex - 1, ey + 1, 3, 1); g.fillRect(ex - 2, ey, 1, 1); g.fillRect(ex + 2, ey, 1, 1);
  }
  g.fillStyle = `rgba(120, 255, 220, ${(0.25 + brillo * 0.6).toFixed(2)})`;
  g.fillRect(x - 13, y - 1, 2, 2); g.fillRect(x + 12, y - 1, 2, 2);
}

function dibujarNpc(n, cx, cy) {
  if (n.n.invisible) return;
  if (n.tapado !== null) { // el disfraz va delante; bajo la ceniza no se ve hasta que salta
    if (n.n.disfraz === 'ceniza' ? n.tapado < 12 : n.tapado === -1 && efectos.disfraz(g, n.n.disfraz, Math.round(n.px) - cx, Math.round(n.py) - cy, -1)) return;
  }
  if (n.n.pk) { dibujarPkNpc(n, cx, cy); return; }
  const hoja = estado.hojaNpcs, sp = hoja?.sprites[n.n.s];
  if (!sp) return;
  const corre = (n.n.actor === 'abedul-campo' || n.n.actor === 'rescate') &&
    rescateActivo(estado.mundo.mapa, estado.historia) && !estado.historia.ocultos.has('bolsa');
  const pose = corre ? persecucion(n.n.actor, performance.now()) : n;
  const f = Math.min(corre ? pose.f : n.cuadro(), sp.n - 1);
  const x = Math.round(pose.px) + 8 - sp.w / 2 - cx, y = Math.round(pose.py) + 16 - sp.h - cy - (n.brinco || 0);
  if (x < -sp.w || y < -sp.h || x > estado.cam.VW || y > estado.cam.VH) return;
  if (pose.dir === 4 && sp.n > 1) {
    g.save();
    g.scale(-1, 1);
    g.drawImage(hoja.img, f * sp.w, sp.y, sp.w, sp.h, -x - sp.w, y, sp.w, sp.h);
    g.restore();
  } else g.drawImage(hoja.img, f * sp.w, sp.y, sp.w, sp.h, x, y, sp.w, sp.h);
  if (n.n.cadena) dibujarCadena(Math.round(n.px) + 8 - cx, Math.round(n.py) + 15 - cy, performance.now());
  if (n.tapado !== null && n.n.disfraz !== 'ceniza') efectos.disfraz(g, n.n.disfraz, Math.round(n.px) - cx, Math.round(n.py) - cy, n.tapado);
}

// Cuadro de texto del juego abajo de la pantalla (en pixeles del GBA, con las letras de la ROM)
const DIALOGO = { ancho: 232, alto: 44, colores: [[98, 98, 98], [208, 208, 200]] };
function dibujarDialogo() {
  const d = estado.dialogo;
  if (!d) return;
  const { VW, VH } = estado.cam;
  const w = Math.min(DIALOGO.ancho, VW - 4), h = DIALOGO.alto;
  const x = Math.floor((VW - w) / 2), y = VH - h - 4;
  // marco: borde oscuro con las esquinas redondeadas, una línea clara por dentro y el fondo blanco
  g.fillStyle = '#303840';
  g.fillRect(x + 2, y, w - 4, h);
  g.fillRect(x, y + 2, w, h - 4);
  g.fillRect(x + 1, y + 1, w - 2, h - 2);
  g.fillStyle = '#a8c0d0';
  g.fillRect(x + 2, y + 2, w - 4, h - 4);
  g.fillStyle = '#ffffff';
  g.fillRect(x + 3, y + 3, w - 6, h - 6);
  const p = d.pantallas[d.i];
  let quedan = Math.floor(d.letras);
  p.lineas.forEach((l, k) => {
    const n = [...l].length;
    if (quedan > 0) {
      if (d.puntos === d.i) dibujarBraille(g, l, x + 10, y + 7 + k * 16, ['#404850', '#dde4ea']);
      else if (fuente.listo) fuente.escribir(g, l, x + 8, y + 5 + k * 16, { colores: DIALOGO.colores, limite: quedan });
      else { g.fillStyle = '#606060'; g.font = '10px sans-serif'; g.textBaseline = 'top'; g.fillText([...l].slice(0, quedan).join(''), x + 8, y + 6 + k * 16); }
    }
    quedan -= n;
  });
  // flechita de "sigue" cuando ya se escribió todo
  if (quedan >= 0 && Math.floor(performance.now() / 300) % 2) {
    g.fillStyle = '#e05038';
    const ax = x + w - 14, ay = y + h - 12;
    g.fillRect(ax, ay, 7, 1); g.fillRect(ax + 1, ay + 1, 5, 1); g.fillRect(ax + 2, ay + 2, 3, 1); g.fillRect(ax + 3, ay + 3, 1, 1);
  }
}

// El POKéMON que sigue a alguien: centrado en su casilla, con los pies abajo (32x32 o 64x64)
const hojasSeguidores = new HojasSeguidores(cargarImagen, (url) => fetch(url).then((r) => (r.ok ? r.json() : Promise.reject(new Error(url)))));
function dibujarSeguidor(s, cx, cy) {
  const img = hojasSeguidores.imagen(s.especie, s.shiny);
  if (!img) return;
  const w = Math.floor(img.width / CUADROS_SEGUIDOR), h = img.height;
  s.distancia = distanciaPara(h); // los grandes van a dos casillas
  const x = Math.round(s.px) + 8 - w / 2 - cx, y = Math.round(s.py) + 16 - h - cy - s.brinco;
  if (x < -w || y < -h || x > estado.cam.VW || y > estado.cam.VH) return;
  if (s.mov?.salto && s.brinco) { // su sombra mientras brinca el bordillo (en los saltitos de cada paso, no)
    g.fillStyle = 'rgba(0, 0, 0, 0.3)';
    g.fillRect(x + w / 2 - 6, y + h - 3 + s.brinco, 12, 2);
  }
  dibujarCuadroSeguidor(img, s.cuadro(performance.now()), x, y);
}
function dibujarCuadroSeguidor(img, { f, espejo }, x, y, c = g) {
  const w = Math.floor(img.width / CUADROS_SEGUIDOR), h = img.height, sx = columnaDe(f, img.volteada) * w;
  if (espejo) {
    c.save();
    c.scale(-1, 1);
    c.drawImage(img, sx, 0, w, h, -x - w, y, w, h);
    c.restore();
  } else c.drawImage(img, sx, 0, w, h, x, y, w, h);
}

// Quien va por el agua (o por el fondo del mar) se ve como un WAILMER, y quien va en BICI, como un SUICUNE: solo el
// POKéMON, sin nadie encima. Son especies: sus hojas son las de los que te siguen. (Y los personajes POKéMON, como ellos.)
const MONTURA = { agua: 320, bici: 245 };
const especieDe = (p) => (p.surf || estado.mundo.mapa.sumergido === true ? MONTURA.agua : p.bici ? MONTURA.bici : especieDePersonaje(p.personaje));

function dibujarPersonaje(p, cx, cy) {
  if (p instanceof Seguidor) { dibujarSeguidor(p, cx, cy); return; }
  if (p instanceof Muneco) { p.dibujar(g, cx, cy); return; }
  if (p instanceof Cosa) { p.dibujar(cx, cy, performance.now()); return; }
  if (p instanceof Npc) {
    if (!p.n.rival && !p.persona) { dibujarNpc(p, cx, cy); return; }
    // El mismo actor en el mapa compartido se ve como el rival de cada jugador.
    if (!p.persona) p.personaje = rivalEsBruno(estado.yo?.personaje) ? 'chico' : 'chica';
  }
  const info = estado.personajes.get(p.personaje) || estado.personajes.get(PERSONAJE_INICIAL);
  if (!info || !estado.atlas) return;
  const f = p.cuadro();
  const x = Math.round(p.px) - cx, y = Math.round(p.py) - cy - 16 - (p.brinco || 0);
  if (x < -24 || y < -32 || x > estado.cam.VW + 8 || y > estado.cam.VH) return; // (los POKéMON son de 32 de ancho)
  const [img, sy] = spriteDe(personajeValido(p.personaje), p.colores, p.partes);
  if (p.brinco && !efectos.sombra(g, p.px, p.py, cx, cy)) { // la sombra en el suelo mientras salta un bordillo
    g.fillStyle = 'rgba(0, 0, 0, 0.3)';
    g.fillRect(x + 3, y + 29 + p.brinco, 10, 2);
  }
  const especie = especieDe(p), pokemon = especie ? hojasSeguidores.imagen(especie) : null;
  if (pokemon) {
    const compas = Math.floor(performance.now() / QUIETO_MS) % 2, pie = p.mov && !p.mov.quieto ? p.pie : compas;
    // con los pies en la casilla, como los que te siguen; en el agua sube y baja
    dibujarCuadroSeguidor(pokemon, cuadroDe(p.mira, pie), x + 8 - Math.floor(pokemon.width / CUADROS_SEGUIDOR / 2), y + 32 - pokemon.height + (especie === MONTURA.agua ? compas : 0));
    return;
  }
  if (p.mira === 4) {
    g.save();
    g.scale(-1, 1);
    g.drawImage(img, f * 16, sy, 16, 32, -x - 16, y, 16, 32);
    g.restore();
  } else g.drawImage(img, f * 16, sy, 16, 32, x, y, 16, 32);
}

// Cuadro actual de cada puerta que se está abriendo o cerrando (encima del suelo, debajo de los personajes)
function dibujarPuertas(cx, cy) {
  const hoja = estado.mundo.puertas;
  if (!hoja) return;
  for (const a of estado.animPuertas.values()) {
    const f = a.seq[Math.min(a.seq.length - 1, Math.floor(a.t / CUADRO_PUERTA))];
    if (f < 0) continue;
    const w = 16 * a.tam;
    g.drawImage(hoja, f * w, a.fila * 32, w, 32, a.x * 16 - cx, (a.y - 1) * 16 - cy, w, 32);
  }
}

// La hierba alta tapa los pies de quien está parado en ella (se vuelve a pintar su mitad de abajo)
// v: el mapa pegado donde está p ({ mundo, ox, oy } de mundosVecinos); la imagen de tu mapa también lo trae
function taparConHierba(p, cx, cy, v = null) {
  const { mapa, abajo } = estado.mundo;
  const tx = Math.round(p.px / 16), ty = Math.round(p.py / 16);
  const suelo = (v ? v.mundo : estado.mundo).anim?.suelo;
  if (suelo && !p.surf && !(p.brinco > 0)) {
    const deQuien = v ? v.mundo.mapa : mapa;
    for (const k of ['larga', 'honda', 'termas']) if (enSuelo(suelo[k], deQuien, tx, ty)) efectos.tapar(g, k, tx * 16 + (v ? v.ox : 0) - cx, ty * 16 + (v ? v.oy : 0) - cy);
  }
  if (!esHierba(v ? v.mundo.mapa : mapa, tx, ty)) return;
  const M = mapa.margen * 16;
  const x = tx * 16 + (v ? v.ox : 0), y = ty * 16 + (v ? v.oy : 0); // en pixeles de tu mapa
  g.drawImage(abajo, M + x, M + y + 9, 16, 7, x - cx, y + 9 - cy, 16, 7);
}

function caja(x, y, w, h, r, fondo) {
  ctx.fillStyle = fondo;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
}

// La posición sale del mundo (S, pixeles por pixel del juego); el tamaño de los textos, de U.
function dibujarNombres(lista, cx, cy, ahora) {
  const { S, U } = estado, { ox, oy } = estado.cam;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  estado.zonas = [];
  const conNombres = menus.ajustes.nombres;
  for (const p of lista) {
    if (p === estado.yo || !(p instanceof Personaje) || p instanceof Npc) continue; // solo los jugadores (en la lista también hay Poké Balls y bayas)
    if (!conNombres && !p.pelea) continue; // sin nombres solo queda la etiqueta de «Peleando»
    // quien se salió de la pantalla no deja su nombre pegado en el borde
    const sx = Math.round(p.px) - cx, sy = Math.round(p.py) - cy - 16;
    if (sx < -16 || sy < -32 || sx > estado.cam.VW || sy > estado.cam.VH) continue;
    if (estado.mundo.acertijo?.seVe(p.px, p.py, estado.yo.px, estado.yo.py) === false) continue; // a oscuras
    ctx.font = `600 ${Math.round(5.5 * U)}px system-ui, "Segoe UI", sans-serif`;
    const k = Math.max(1, Math.round(U * 0.55)); // pixeles por pixel de la letra
    const conFuente = fuente.listo, ancho = conFuente ? fuente.ancho(p.nombre, 'pequena') : 0;
    const w = conFuente ? (ancho + 5) * k : ctx.measureText(p.nombre).width + 4 * U, h = conFuente ? 13 * k : 8 * U;
    // sobre la cabeza: el dibujo mide 32 de alto y empieza 16 arriba de su casilla
    let x = (Math.round(p.px) - cx + 8) * S + ox;
    let y = (Math.round(p.py) - cy - 16) * S + oy - h / 2 - S;
    x = Math.max(w / 2 + U, Math.min(lienzo.width - w / 2 - U, x));
    y = Math.max(h / 2 + 10 * U, Math.min(lienzo.height - h / 2 - U, y));
    caja(x - w / 2, y - h / 2, w, h, 2 * k, 'rgba(0, 0, 0, 0.55)');
    if (conFuente) {
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.translate(Math.round(x - (ancho * k) / 2), Math.round(y - h / 2));
      ctx.scale(k, k);
      fuente.escribir(ctx, p.nombre, 0, 0, { fuente: 'pequena', colores: [deHex(p.color), [16, 16, 24]] });
      ctx.restore();
    } else {
      ctx.fillStyle = p.color;
      ctx.fillText(p.nombre, x, y + U * 0.4);
    }
    if (p.pelea) { // "Peleando" encima del nombre; con clic (o V) se mira la pelea
      ctx.font = `700 ${Math.round(5 * U)}px system-ui, "Segoe UI", sans-serif`;
      const t = '⚔ Peleando', wp = ctx.measureText(t).width + 5 * U, hp = 7.5 * U, yp = y - h / 2 - hp / 2 - U;
      const brillo = 0.75 + 0.25 * Math.sin(ahora / 250);
      caja(x - wp / 2, yp - hp / 2, wp, hp, 2 * U, `rgba(200, 30, 45, ${brillo})`);
      ctx.fillStyle = '#fff';
      ctx.fillText(t, x, yp + U * 0.4);
      estado.zonas.push({ id: p.id, x: x - wp / 2, y: yp - hp / 2, w: wp, h: hp + h + U });
    }
  }
}

function partirLineas(texto, ancho) {
  const palabras = texto.split(' ');
  const lineas = [];
  let actual = '';
  for (const p of palabras) {
    const prueba = actual ? `${actual} ${p}` : p;
    if (ctx.measureText(prueba).width <= ancho || !actual) actual = prueba;
    else { lineas.push(actual); actual = p; }
  }
  if (actual) lineas.push(actual);
  return lineas;
}

// El chat, abajo a la izquierda. Con las letras del juego (estado.letras) se escribe con ellas, a K pixeles de la
// pantalla por pixel de letra (como las ventanas de la página) y con su sombra; sin ellas, con las del sistema.
function dibujarChat(ahora) {
  const S = estado.U, pix = estado.letras === true, k = estado.K || 2;
  const visibles = estado.mensajes.filter((m) => estado.chatAbierto || ahora - m.t < 15000).slice(estado.chatAbierto ? -8 : -5);
  if (!visibles.length) return;
  ctx.font = pix ? `${16 * k}px "Quetzal Chica", sans-serif` : `${Math.round(6.5 * S)}px system-ui, "Segoe UI", sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = pix ? 'alphabetic' : 'top';
  const alto = pix ? 11 * k : 8.5 * S, margen = pix ? 4 * k : 3 * S;
  // a la derecha está la barra de botones (unos 222 pixeles del juego): el chat llega hasta ella
  const ancho = pix ? Math.max(150 * k, Math.min(lienzo.width - 232 * k, 300 * k)) : Math.min(lienzo.width * 0.72, 210 * S);
  const base = pix ? 9 * k : 0; // del tope del renglón a la línea donde se apoyan las letras
  const filas = [];
  for (const m of visibles) {
    const prefijo = m.nombre ? `${m.nombre}: ` : '';
    partirLineas(prefijo + m.texto, ancho - 3 * margen).forEach((l, i) => filas.push({ m, l, primera: i === 0, prefijo }));
  }
  const abajo = lienzo.height - (estado.chatAbierto ? (pix ? 28 * k : 16 * S) : (pix ? 4 * k : 3 * S));
  let y = Math.round(abajo - filas.length * alto);
  if (pix) {
    caja(margen - k, y - 3 * k, ancho + 2 * k, filas.length * alto + 6 * k, 4 * k, 'rgba(9, 12, 22, 0.8)');
    caja(margen, y - 2 * k, ancho, filas.length * alto + 4 * k, 3 * k, 'rgba(29, 37, 64, 0.82)');
  } else caja(margen, y - S, ancho, filas.length * alto + 2 * S, 2 * S, 'rgba(0, 0, 0, 0.55)');
  const escribir = (t, x, color) => {
    if (pix) { ctx.fillStyle = '#090c16'; ctx.fillText(t, x + k, y + base + k); }
    ctx.fillStyle = color;
    ctx.fillText(t, x, y + base);
  };
  for (const f of filas) {
    let x = margen * 2;
    if (f.primera && f.prefijo) {
      escribir(f.prefijo, x, f.m.color);
      x += Math.round(ctx.measureText(f.prefijo).width);
      escribir(f.l.slice(f.prefijo.length), x, '#f8f8f8');
    } else escribir(f.l, x, f.m.nombre ? '#f8f8f8' : f.m.color);
    y += alto;
  }
}

// Nombre del lugar: baja desde arriba, se queda un rato y vuelve a subir (como el cartel del juego)
function dibujarCartel(ahora) {
  const c = estado.cartel;
  if (!c || ahora >= c.hasta) return;
  const w = Math.max(80, fuente.ancho(c.texto) + 24), h = 24;
  const baja = Math.max(0, Math.min(1, (ahora - (c.desde ?? c.hasta - 4000)) / 250, (c.hasta - ahora) / 250));
  const y = Math.round(-h + (h + 4) * baja);
  marcos.dibujar(g, estado.marco, 4, y, w, h);
  fuente.escribir(g, c.texto, 4 + Math.floor(w / 2), y + 5, { colores: TINTA, alinear: 'centro' });
}

// El objetivo de la historia arriba a la derecha, chiquito (Q lo oculta)
function mostrarObjetivo() {
  const h = estado.historia;
  const ocultar = !h?.activa || !h.objetivo || estado.panorama || estado.escena || estado.cine || estado.dialogo || estado.viaje
    || iniciales.abierta || (rescateActivo(estado.mundo.mapa,h) && !h.ocultos.has('bolsa'));
  if (objetivo.hidden !== Boolean(ocultar)) objetivo.hidden = Boolean(ocultar);
}

// Menú de opciones de la historia (el inicial, a dónde va el colectivo...), a la derecha sobre el cuadro de texto
function dibujarOpciones() {
  const o = estado.opciones;
  if (!o) return;
  const { VW, VH } = estado.cam;
  const visibles = Math.min(o.lista.length, Math.max(3, Math.floor((VH - 60) / 16)));
  const desde = Math.max(0, Math.min(o.i - visibles + 1, o.lista.length - visibles));
  const anchoTexto = Math.max(...o.lista.map((t) => (fuente.listo ? fuente.ancho(t) : [...t].length * 6)));
  const w = Math.min(VW - 8, anchoTexto + 30), h = 12 + visibles * 16;
  // pegado a la orilla derecha del cuadro de texto (que va al centro), no a la de la pantalla
  const x = Math.min(VW - w - 4, Math.floor((VW + Math.min(DIALOGO.ancho, VW - 4)) / 2) - w), y = VH - DIALOGO.alto - 8 - h;
  marcos.dibujar(g, estado.marco, x, y, w, h);
  for (let k = 0; k < visibles; k++) {
    const i = desde + k, ty = y + 5 + k * 16;
    if (i === o.i) { g.fillStyle = '#e05038'; g.fillRect(x + 9, ty + 4, 2, 7); g.fillRect(x + 11, ty + 5, 2, 5); g.fillRect(x + 13, ty + 6, 2, 3); }
    if (fuente.listo) fuente.escribir(g, o.lista[i], x + 18, ty, { colores: TINTA });
    else { g.fillStyle = '#404040'; g.font = '10px sans-serif'; g.textBaseline = 'top'; g.fillText(o.lista[i], x + 18, ty + 2); }
  }
}

// Avisos cortos arriba al centro, en una ventanita del juego
function dibujarAviso(ahora) {
  const a = estado.aviso;
  if (!a || ahora > a.hasta) return;
  const { VW } = estado.cam;
  const lineas = fuente.partir(a.texto, Math.min(216, VW - 32)).slice(0, 3);
  const w = Math.min(VW - 8, Math.max(...lineas.map((l) => fuente.ancho(l))) + 24), h = 12 + lineas.length * 14;
  const x = Math.floor((VW - w) / 2), y = 30;
  marcos.dibujar(g, estado.marco, x, y, w, h);
  lineas.forEach((l, k) => fuente.escribir(g, l, x + Math.floor(w / 2), y + 5 + k * 14, { colores: TINTA, alinear: 'centro' }));
}

function dibujarAvisos(ahora) {
  const S = estado.U;
  ctx.textBaseline = 'middle';
  if (!estado.hudJuego && estado.cartel && ahora < estado.cartel.hasta) { // nombre del lugar, como al entrar a un mapa
    ctx.font = `600 ${Math.round(7 * S)}px system-ui, "Segoe UI", sans-serif`;
    ctx.textAlign = 'left';
    const w = ctx.measureText(estado.cartel.texto).width + 10 * S;
    caja(4 * S, 4 * S, w, 14 * S, 3 * S, 'rgba(10, 30, 20, 0.85)');
    ctx.fillStyle = '#ffffff';
    ctx.fillText(estado.cartel.texto, 9 * S, 11.5 * S);
  }
  if (estado.aviso) {
    if (ahora > estado.aviso.hasta) estado.aviso = null;
    else if (!estado.hudJuego) {
      ctx.font = `${Math.round(6.5 * S)}px system-ui, "Segoe UI", sans-serif`;
      ctx.textAlign = 'center';
      const wa = ctx.measureText(estado.aviso.texto).width + 12 * S;
      caja((lienzo.width - wa) / 2, 24 * S, wa, 13 * S, 3 * S, 'rgba(0, 0, 0, 0.75)');
      ctx.fillStyle = '#fff27a';
      ctx.fillText(estado.aviso.texto, lienzo.width / 2, 30.8 * S);
    }
  }
  if (estado.fase === 'perdido') {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.fillRect(0, 0, lienzo.width, lienzo.height);
    ctx.font = `600 ${Math.round(8 * S)}px system-ui, "Segoe UI", sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    const seg = Math.max(0, Math.ceil((estado.reintentoEn - ahora) / 1000));
    ctx.fillText('Se perdió la conexión', lienzo.width / 2, lienzo.height / 2 - 6 * S);
    ctx.font = `${Math.round(6 * S)}px system-ui, "Segoe UI", sans-serif`;
    ctx.fillText(seg ? `Reintentando en ${seg} s…` : 'Reintentando…', lienzo.width / 2, lienzo.height / 2 + 6 * S);
  }
}

// Detrás del menú se ve el lugar donde vas a aparecer, con sus NPCs, paseando la cámara despacio
function dibujarFondoMenu(ahora) {
  const { mapa, abajo, arriba } = estado.mundo;
  const M = mapa.margen * 16;
  const { VW, VH, ox, oy } = estado.cam, S = estado.S;
  const [ix, iy] = Array.isArray(mapa.inicio) ? mapa.inicio : [mapa.ancho >> 1, mapa.alto >> 1];
  const cx = Math.round(ix * 16 + 8 + Math.sin(ahora / 9000) * 56 - VW / 2);
  const cy = Math.round(iy * 16 + 8 + Math.cos(ahora / 13000) * 28 - VH / 2);
  g.fillStyle = '#000';
  g.fillRect(0, 0, VW, VH);
  g.drawImage(abajo, -M - cx, -M - cy);
  pintarAnimados(0, M, cx, cy, ahora);
  for (const n of [...estado.mundo.npcs.filter(Boolean)].sort((a, b) => a.py - b.py)) dibujarPersonaje(n, cx, cy);
  g.drawImage(arriba, -M - cx, -M - cy);
  pintarAnimados(1, M, cx, cy, ahora);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, lienzo.width, lienzo.height);
  ctx.drawImage(pantalla, ox, oy, VW * S, VH * S);
  ctx.fillStyle = 'rgba(6, 14, 10, 0.45)';
  ctx.fillRect(0, 0, lienzo.width, lienzo.height);
}

// El agua, las flores... del mapa actual (capa 0 sobre lo de abajo, 1 sobre lo de arriba)
function pintarAnimados(capa, M, cx, cy, ahora) {
  const anim = estado.mundo?.anim;
  if (!anim) return;
  if (capa === 0) anim.actualizar(ahora);
  anim.dibujar(g, capa, -M - cx, -M - cy, estado.cam.VW, estado.cam.VH, estado.mundo.acertijo?.parches, estado.mundo.mapa);
}

// El botón de la tecla U: la BICI o, en el agua honda, BUCEAR (la primera vez también se avisa)
function ponerBotonU(yo) {
  const mapa = estado.mundo?.mapa, bucea = Boolean(yo && mapa) && !yo.mov && (mapa.sumergido ? bucearEn(mapa, yo.x, yo.y) : estado.mo.buceo && bucearEn(mapa, yo.x, yo.y));
  if (bucea && !mapa.sumergido && !estado.sabeBucear && !estado.dialogo && !estado.viaje) { estado.sabeBucear = true; avisar('El agua es muy honda aquí: con U puedes BUCEAR.'); }
  if (yo?.mov && menus.botonU === 'buceo' && (mapa?.sumergido || yo.surf)) return; // que no parpadee al nadar
  menus.ponerBotonU(bucea ? (mapa.sumergido ? 'sube' : 'buceo') : yo && estado.mo.bici === true && !yo.surf && conBici(mapa) ? (yo.bici ? 'baja' : 'bici') : null);
}

function dibujar(ahora) {
  mando.actualizar(estado.fase === 'jugando', ventana.abierta && ventana.rol === 'jugador'
    && !ventana.terminada && ventanas.foco === $('combate') && ventanas.activa === ventanas.foco);
  ajustar();
  const S = estado.S;
  const yo = estado.yo;
  ponerBotonU(yo);
  ctx.imageSmoothingEnabled = false;
  if (!yo || !estado.mundo) {
    if (estado.mundo && !form.hidden) { dibujarFondoMenu(ahora); return; }
    ctx.fillStyle = '#0b1a12';
    ctx.fillRect(0, 0, lienzo.width, lienzo.height);
    return;
  }
  // con el cuadro de texto abierto (alguien habla, eliges algo) o una cinemática se quitan las ventanas, la barra de
  // botones y tu equipo; pero en la pelea de una escena no: la escena espera quieta detrás y la pelea tiene que verse
  const enPelea = peleando() || (ventana.abierta && ventana.demo);
  const tapado = Boolean(estado.dialogo || estado.opciones || estado.escena || (estado.cine && !enPelea) || iniciales.abierta);
  if (tapado !== estado.tapado) {
    estado.tapado = tapado;
    $('pantalla').classList.toggle('en-dialogo',tapado);
    for (const id of ['menu-mmo', 'hud-equipo', 'zona-mmo']) $(id).classList.toggle('con-dialogo', tapado);
  }
  const { mapa, abajo, arriba } = estado.mundo;
  const M = mapa.margen * 16;
  const { VW, VH, ox, oy } = estado.cam;
  const paso = estado.panorama && !menus.abierto ? Math.max(0, Math.min(1, (ahora-isla.inicio-1950)/1350)) : 0;
  const avance = paso*paso*(3-2*paso);
  const cine = estado.cine?.c, foco = cine?.camara ?? yo, [temblor, brinca] = cine?.sacudida ?? sacudidaSuelta(ahora); // la cámara puede irse a otro lado
  const cx = estado.panorama ? Math.round(472+(yo.px+8-472)*avance) - (VW>>1) : Math.round(foco.px) - estado.cam.x + temblor;
  const cy = estado.panorama ? Math.round(532+(yo.py+8-532)*avance) - (VH>>1) : Math.round(foco.py) - estado.cam.y + brinca;
  const col = menus.coliseo.estado, t = col?.torneo;
  const final = t?.estado === 'jugando' && t.ronda === t.rondas.length-1;
  const campeon = col?.salon[0];
  g.fillStyle = '#000';
  g.fillRect(0, 0, VW, VH);
  g.drawImage(abajo, -M - cx, -M - cy);
  pintarAnimados(0, M, cx, cy, ahora);
  const { acertijo } = estado.mundo;
  acertijo?.dibujarPiezas(g, 0, cx, cy, ahora);
  acertijo?.dibujarGiros(g, cx, cy);
  if (mapa.id === '91.0' && mapa.adornos) isla.dibujar(g,estado,cx,cy,ahora,final,campeon,retratoDe); // gradas y luces de la isla de antes
  dibujarPuertas(cx, cy);
  dibujarCierres(g, estado.mundo, estado.cierres, estado.historia, cx, cy);
  efectos.dibujarSuelo(g, cx, cy);
  const miraTierra = estado.excavacion?.mapa === mapa.id && dibujarMonticulos(g, estado.excavacion.puntos, cx, cy, ahora, yo);
  if ((estado.escena?.camion || estado.cine?.camion) && camion.naturalWidth) g.drawImage(camion,80,0,48,48,16-cx,128-cy,48,48);
  const todos = [...estado.mundo.cosas.filter((c) => c.visible), ...(estado.mundo.munecos ?? []), ...estado.mundo.npcs.filter((n) => n && !oculto(n)), ...(estado.escena?.npc ? [estado.escena.npc] : []), ...(cine?.actores.map((a) => a.p) ?? []), ...otrosVisibles(), ...(estado.viaje?.oculto || cine?.yoSeVe === false ? [] : [yo])].sort((a, b) => a.py - b.py || (a === yo) - (b === yo));
  // la gente de los mapas pegados que cabe en la pantalla, cada quien en su lugar (ver mundosVecinos)
  const lejos = new Map();
  for (const v of mundosVecinos()) {
    for (const n of [...v.mundo.cosas.filter((c) => c.visible), ...v.mundo.npcs]) {
      if (!n || oculto(n)) continue;
      const x = n.px + v.ox - cx, y = n.py + v.oy - cy;
      if (x > -64 && y > -64 && x < VW + 64 && y < VH + 64) lejos.set(n, v);
    }
  }
  const fila = (p) => p.py + (lejos.get(p)?.oy ?? 0);
  // los POKéMON que siguen a alguien (el tuyo y los de los demás)
  const seguidores = [...otrosVisibles(), ...(estado.viaje?.oculto ? [] : [yo])].map((p) => (p.bici || mapa.sumergido ? null : p.seguidor)).filter((s) => s?.visible);
  const enOrden = lejos.size || seguidores.length
    ? [...todos, ...seguidores, ...lejos.keys()].sort((a, b) => fila(a) - fila(b) || (a === yo) - (b === yo)) : todos;
  // La capa superior contiene el tablero. Mantener el orden de las filas en cada altura.
  const encima = [];
  const pintarPersona = (p) => {
    const v = lejos.get(p);
    if (v) { dibujarPersonaje(p, cx - v.ox, cy - v.oy); taparConHierba(p, cx, cy, v); }
    else { dibujarPersonaje(p, cx, cy); taparConHierba(p, cx, cy); }
  };
  for (const p of enOrden) {
    efectos.dibujarHasta(g, cx, cy, ahora, fila(p));
    if (sobrePuente(lejos.get(p)?.mundo.mapa ?? mapa, p)) encima.push(p);
    else pintarPersona(p);
  }
  efectos.dibujarHasta(g, cx, cy, ahora);
  g.drawImage(arriba, -M - cx, -M - cy);
  pintarAnimados(1, M, cx, cy, ahora);
  acertijo?.dibujarPiezas(g, 1, cx, cy, ahora);
  for (const p of encima) pintarPersona(p);
  if (mapa.id === '91.0' && mapa.adornos) isla.banderas(g,cx,cy);
  if (mapa.id === '91.0' && campeon) {
    g.save();
    g.imageSmoothingEnabled = false;
    g.filter = 'sepia(1) saturate(4) brightness(2.4)';
    for (const p of todos) if (p.nombre === campeon.nombre) g.drawImage(isla.corona,p.px-cx-1,p.py-cy-23,18,18);
    g.restore();
  }
  // lluvia, niebla... (el del mapa en la ROM o el que le pone la historia)
  clima.poner(estado.cine?.clima ?? climaDe(mapa, estado.historia?.climas), ahora);
  clima.dibujar(g, ahora, cx, cy, VW, VH);
  dibujarMarcas(enOrden, lejos, cx, cy, ahora);
  if (mapa.id === '24.10' && fuente.listo && !cine) {
    const jefe = todos.find(p => p.n?.actor === 'jefe-papu');
    if (jefe) {
      const x = Math.round(jefe.px) + 8 - cx, y = Math.round(jefe.py) - 33 - cy;
      const ancho = fuente.ancho(jefe.nombre, 'pequena') + 8;
      g.fillStyle = '#302238';
      g.fillRect(x - Math.floor(ancho / 2), y, ancho, 15);
      fuente.escribir(g, jefe.nombre, x, y, { fuente: 'pequena', alinear: 'centro', colores: [[255,214,92],[102,51,32]] });
    }
  }
  if (miraTierra && fuente.listo && !cine && !estado.viaje && !estado.dialogo && !estado.opciones && !estado.escena)
    indicarExcavar(g, fuente, yo.x * 16 + 8 - cx, yo.y * 16 - 38 - cy);
  acertijo?.dibujarOscuro(g, Math.round(yo.px) + 8 - cx, Math.round(yo.py) + 8 - cy, VW, VH);
  if (cine) dibujarCine(cine, cx, cy, ahora);
  estado.hudJuego = marcos.listo && fuente.listo;
  if (estado.hudJuego && !estado.panorama) { dibujarCartel(ahora); dibujarAviso(ahora); }
  mostrarObjetivo();
  if (estado.visto && estado.visto.t < 40) dibujarAdmiracion(estado.visto.npc, cx, cy, estado.visto.t);
  if (estado.sorpresa && !yo.mov) dibujarAdmiracion(yo, cx, cy, estado.sorpresa.t);
  dibujarDialogo();
  dibujarOpciones();
  iniciales.dibujar(g, VW, VH, ahora);
  if (estado.escena?.fase === 'camioneta') {
    interior(g, camion, spriteDe(personajeValido(yo.personaje), yo.colores, yo.partes), estado.escena.t, VW, VH);
  }
  ctx.fillStyle = '#000'; // el borde de menos de un pixel del juego que pueda quedar
  ctx.fillRect(0, 0, lienzo.width, lienzo.height);
  if (estado.panorama && !menus.abierto) {
    // Travelling desde las gradas hasta la casilla real de desembarco.
    const escala = S+(escalas(lienzo.width,lienzo.height).S-S)*avance;
    ctx.drawImage(pantalla,Math.round((lienzo.width-VW*escala)/2),Math.round((lienzo.height-VH*escala)/2),VW*escala,VH*escala);
  } else ctx.drawImage(pantalla, ox, oy, VW * S, VH * S);
  if (estado.panorama) {
    estado.zonas = [];
    if (!menus.abierto) {
      const edad = ahora - isla.inicio;
      ctx.globalAlpha = Math.max(0,Math.min(1,(3100-edad)/600));
      if (marcos.listo && fuente.listo) {
        const nombre = 'ISLA COLISEO', w = fuente.ancho(nombre)+32;
        const zoom = Math.max(1, Math.floor(Math.min(lienzo.width/(w+20), lienzo.height/210)));
        ctx.save();
        ctx.translate(Math.round((lienzo.width-w*zoom)/2),Math.round(lienzo.height*.79));
        ctx.scale(zoom,zoom);
        marcos.dibujar(ctx, estado.marco, 0, 0, w, 28);
        fuente.escribir(ctx,nombre,Math.floor(w/2),7,{ colores:TINTA, alinear:'centro' });
        ctx.restore();
      }
      ctx.globalAlpha=1;
    }
  } else if (!iniciales.abierta && !cine && estado.escena?.fase !== 'camioneta') dibujarNombres(todos, cx, cy, ahora);
  const negro = negrura();
  if (negro > 0) {
    ctx.fillStyle = `rgba(0, 0, 0, ${negro})`;
    ctx.fillRect(0, 0, lienzo.width, lienzo.height);
  }
  if (!estado.panorama && !espectaculo.escena && !tapado) dibujarChat(ahora);
  dibujarAvisos(ahora);
  ventana.dibujar(ahora);
}

// El juego avanza a 60 ticks por segundo. Normalmente los da cada cuadro de requestAnimationFrame; con la pestaña
// escondida (o la ventana minimizada) el navegador ya no da cuadros y frena los temporizadores de la página, así
// que un trabajador (reloj.js, cuyos temporizadores no se frenan) manda un pulso cada 100 ms y, si hace rato que no
// hubo cuadro, se avanzan los ticks que faltan sin dibujar. Así los demás, los NPCs, las puertas y la pelea siguen
// en segundo plano y al volver todo está donde debe, sin repetir de golpe lo que pasó.
let ultimo = performance.now(), acumulado = 0, ultimoCuadro = performance.now();
function ponerseAlDia(ahora, tope) {
  acumulado += Math.min(tope, Math.max(0, ahora - ultimo));
  ultimo = Math.max(ultimo, ahora);
  while (acumulado >= PASO_MS) { acumulado -= PASO_MS; try { tick(); } catch (e) { fallo('al avanzar', e); } }
}
// Un error en un cuadro no puede dejar la pantalla congelada con el juego andando detrás: se anota y se sigue
const fallos = new Set();
function fallo(donde, e) {
  const texto = `${donde}: ${e?.stack ?? e}`;
  if (fallos.has(texto) || fallos.size > 30) return; // cada uno, una vez
  fallos.add(texto);
  console.error(texto);
}
let cuadroPedido = 0;
function bucle(ahora) {
  cuadroPedido = requestAnimationFrame(bucle); // primero el siguiente: pase lo que pase en este, sigue habiendo cuadros
  ultimoCuadro = performance.now();
  ponerseAlDia(ahora, 250);
  try {
    dibujar(ahora);
    if (!form.hidden) dibujarVista(ahora);
  } catch (e) {
    fallo('al dibujar', e);
    for (const c of [ctx, g]) { // sin escalas ni transparencias a medias (lo ya dibujado se queda)
      for (let k = 0; k < 8; k++) c.restore();
      c.setTransform(1, 0, 0, 1, 0, 0);
      Object.assign(c, { globalAlpha: 1, globalCompositeOperation: 'source-over', filter: 'none' });
    }
  }
}
function pulso() {
  const ahora = performance.now();
  if (ahora - ultimoCuadro < 250) return; // hay cuadros: el bucle se encarga
  if (!document.hidden && ahora - ultimoCuadro > 2000) { // a la vista y sin cuadros (algunos celulares los pierden al volver de otra app)
    cancelAnimationFrame(cuadroPedido);
    cuadroPedido = requestAnimationFrame(bucle);
  }
  ponerseAlDia(ahora, 60000);
  ventana.avanzar(ahora, false);
}
try {
  new Worker(new URL('./reloj.js', import.meta.url)).onmessage = pulso;
} catch {
  setInterval(pulso, 250); // sin trabajadores: el temporizador de la página (en segundo plano, una vez por segundo)
}

// ---------------------------------------------------------------- inicio

async function iniciar() {
  leerGuardado();
  aplicarMarco();
  ajustar();
  cuadroPedido = requestAnimationFrame(bucle);
  try {
    const r = await fetch('/info');
    const info = await r.json();
    estado.info = info;
    if (info.protocolo !== PROTOCOLO) {
      $('info').textContent = 'Esta página es de otra versión que el servidor: recárgala.';
      return;
    }
    const n = Number.isInteger(info.jugadores) ? info.jugadores : 0;
    const lugar = limpiarTexto(info.lugar, 40);
    $('info').textContent = `${lugar}: ${n} ${n === 1 ? 'jugador conectado' : 'jugadores conectados'}.`;
    $('fila-clave').hidden = !info.clave;
    ponerModo(estado.sesion && info.cuentas ? 'pase' : estado.modo);
    const ri = await fetch('/datos/indice.json');
    if (!ri.ok) throw new Error('el servidor no tiene los datos de la ROM (¿corriste el extractor?)');
    const indice = await ri.json();
    sonido.configurar(indice.audio);
    ventana.cargarRecursos();
    const mus = indice.audio?.combate || {};
    ventana.musicas = Object.fromEntries(Object.entries(mus).filter(([k, v]) => /^[a-zA-Z]{1,24}$/.test(k) && Number.isInteger(v)));
    fuente.cargar().catch(() => {}); // sin las letras del juego, se usan las del navegador
    if (indice.interfaz) cargarLetras();
    if (indice.interfaz?.marcos) marcos.cargar().then(aplicarMarco).catch(() => {}); // sin marcos, los de la página
    hojasSeguidores.precargar(Object.values(MONTURA)); // para que no se te vea a ti sobre el agua mientras llegan
    if (indice.iniciales) iniciales.cargar().catch(() => {}); // sin la pantalla de iniciales, el menú de texto
    await Promise.all([cargarPersonajes(indice), cargarHojaNpcs(indice), cargarMundo(String(info.mapa))]);
  } catch (e) {
    $('info').textContent = 'No pude hablar con el servidor.';
    $('error').textContent = e.message;
  }
}

// Para probar: con #depurar en la dirección, el estado queda a la vista en la consola, y cuadros(n) avanza el juego
// n cuadros aunque la pestaña esté escondida (el navegador pausa requestAnimationFrame en segundo plano)
if (location.hash === '#depurar') {
  globalThis.quetzal = { estado, ventanas, ventana, menus, cuadros(n = 1) { for (let i = 0; i < n; i++) tick(); dibujar(performance.now()); } };
}

iniciar();
