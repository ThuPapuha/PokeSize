// La mochila y el dinero de cada cuenta en la historia, las tiendas, los Centros Pokémon, el premio por ganarle a un
// entrenador y lo que pasa cuando no te quedan Pokémon (pierdes parte del dinero y vuelves al último Centro
// Pokémon donde estuviste, o al del último pueblo con Centro por el que pasaste; si no hay ninguno, a tu casa).
// Los invitados no tienen mochila propia: en las peleas tienen de todo sin límite, como antes.
// Nada de lo que llega se ejecuta: cada mensaje se revisa (número de objeto, cantidad, a quién) antes de tocar nada.
import { MEDICINAS, efectoMedicina, esBall } from './combate/objetos.mjs';
import { validarEquipo, calcularStats, curvaDe, generoDe, sinSalud, puedePelear, MAX_EQUIPO } from './combate/pokemon.mjs';
import { expParaNivel, NIVEL_MAX } from '../publico/crecimiento.js';
import { puedePisar, casillaDeEnfrente, celda } from '../publico/reglas.js';
import { movsPorNivel } from './historia.mjs';
import { CANAS } from './hallazgos.mjs';
import { BICIS } from './mo.mjs';
import { evolutivos, porObjeto } from './evoluciones.mjs';
import { EQUIPO_EV, PRODUCTOS_EV, esMejora, mejorar, sinVenta, topeDe } from './mejoras.mjs';
import { AMULETO, MULT_AMULETO, DURACION_AMULETO, restanteAmuleto, activarAmuleto, probShiny, unoDe, minutos } from './shiny.mjs';
import { precioVenta } from '../publico/venta.js';

export const DINERO_INICIAL = 3000;
export const MAX_DINERO = 999999;
const MAX_CANTIDAD = 999;
const MAX_DISTINTOS = 400;
const MAX_COMPRA = 99;
const ESPERA_MS = 120000;
const TIENDA_MS = 10 * 60000;
// ¿Es un mapa de otra región que la tuya? (la Isla Coliseo: ahí te curan, pero no es a donde vuelves sin POKéMON)
const fueraDeTuRegion = (j, mapa) => Boolean(j.region && mapa?.region && mapa.region !== j.region);
const INICIAL = { 'Poké Ball': 5, Potion: 3 }; // con lo que empiezas (las cuentas de antes también)
const REPELENTES = { Repel: 100, 'Super Repel': 200, 'Max Repel': 250 };
// Lo que venden las tiendas: crece con tus medallas (como en los juegos nuevos)
const TIENDA = [
  [0, ['Poké Ball', 'Potion', 'Antidote', 'Paralyze Heal', 'Repel']],
  [1, ['Great Ball', 'Super Potion', 'Burn Heal', 'Ice Heal', 'Awakening', 'Super Repel']],
  [3, ['Hyper Potion', 'Revive', 'Full Heal', 'Max Repel', AMULETO]],
  [5, ['Ultra Ball']],
  [7, ['Full Restore']],
];
const MEDICINAS_COMUNES = ['Max Potion', 'Max Revive'];
// Cada tienda general conserva los básicos y añade productos propios de la zona.
const LOCALES = new Map();
for (const [mapas, productos] of [
  [['2.4', '34.20', '38.0'], ['Heal Ball', 'Friend Ball']],
  [['6.3', '38.18'], ['Nest Ball', 'Leaf Stone']],
  [['8.6', '34.65', '38.36'], ['Silk Scarf', 'Luxury Ball']],
  [['9.13', '38.32', '35.10'], ['Net Ball', 'Lure Ball', 'Mystic Water']],
  [['10.7', '39.5'], ['Quick Ball', 'Magnet', 'Thunder Stone']],
  [['11.7', '38.6'], ['Heavy Ball', 'Hard Stone', 'Rocky Helmet']],
  [['12.4', '34.4', '38.56'], ['Nest Ball', 'Silver Powder', 'Miracle Seed']],
  [['14.5', '38.80'], ['Twisted Spoon', 'Light Clay', 'Moon Stone']],
  [['15.4', '39.17'], ['Dive Ball', 'Water Stone', 'Shell Bell']],
  [['4.4', '38.72'], ['Heat Rock', 'Charcoal', 'Fire Stone']],
  [['5.0', '35.106'], ['Sharp Beak', 'Repeat Ball']],
  [['34.40', '38.26'], ['Dusk Ball', 'Spell Tag', 'Dusk Stone']],
  [['34.12'], ['Dragon Fang', 'Dragon Scale', 'Ice Stone']],
  [['39.27', '38.114'], ['Sun Stone', 'Dawn Stone', 'Timer Ball']],
  [['16.10', '34.96', '38.73', '26.60'], ['Focus Sash', 'Life Orb', 'Leftovers']],
]) for (const mapa of mapas) LOCALES.set(mapa, productos);
// Puestos cuyos productos originales todavía no tienen efecto en el motor.
const ALTERNATIVAS = {
  'X Speed': ['Choice Scarf', 'Choice Band', 'Choice Specs', 'Muscle Band', 'Wise Glasses', 'Scope Lens'],
  'Sea Incense': ['Mystic Water', 'Miracle Seed', 'Charcoal', 'Twisted Spoon', 'Hard Stone', 'Sharp Beak'],
  'Pewter Crunchies': ['Fresh Water', 'Soda Pop', 'Lemonade', 'Full Heal'],
};
// Las MT que se venden (por el movimiento que enseñan): también van llegando con las medallas. Una MT no se gasta.
const TIENDA_MT = [
  [1, ['Protect', 'Facade', 'Hidden Power']],
  [2, ['Dig', 'Shock Wave', 'Secret Power']],
  [3, ['Light Screen', 'Reflect', 'Return']],
  [4, ['Shadow Ball', 'Sludge Bomb', 'Iron Tail']],
  [5, ['Ice Beam', 'Flamethrower', 'Psychic']],
  [6, ['Calm Mind', 'Bulk Up', 'Steel Wing']],
  [7, ['Earthquake', 'Blizzard', 'Fire Blast', 'Thunder']],
  [8, ['Hyper Beam', 'Solar Beam', 'Overheat']],
];
// La MT que regala cada líder con su medalla (como en los juegos)
const MT_DE_MEDALLA = { 1: 'Giga Drain', 2: 'Attract', 3: 'Brick Break', 4: 'Water Pulse', 5: 'Aerial Ace', 6: 'Thunderbolt', 7: 'Rock Tomb', 8: 'Dragon Claw' };
const MT_FIJAS = new Set([...TIENDA_MT.flatMap(([, movs]) => movs), ...Object.values(MT_DE_MEDALLA)]);
const HORA = 3600000, MT_POR_TURNO = 6;
// Mapa y número del dependiente. El desfase da a cada ciudad su propia selección de MT.
const COMBATE = ['Focus Sash', 'Life Orb', 'Leftovers', 'Rocky Helmet', 'Assault Vest', 'Heavy-Duty Boots', 'Eviolite', 'Weakness Policy'];
const ALMACENES = {
  // Calagua
  '13.18#4': { nombre: 'ENTRENAMIENTO', extras: [...PRODUCTOS_EV, ...EQUIPO_EV] },
  '13.18#5': { nombre: 'MT Y COMBATE', desfase: 0, extras: COMBATE },
  '13.19#4': { nombre: 'MEGAPIEDRAS', mega: true },
  '13.20#3': { nombre: 'GEMAS Y TERALITOS', tera: true },
  // Azulona
  '38.37#1': { nombre: 'MT Y COMBATE', desfase: 1, extras: [...COMBATE, ...EQUIPO_EV] },
  '38.38#3': { nombre: 'CUIDADOS Y MENTAS', extras: PRODUCTOS_EV, mentas: true },
  '38.39#3': { nombre: 'MEGAS Y TERALITOS', mega: true, tera: true },
  // Trigal ya tiene puestos propios de EV, mentas, teralitos y megapiedras.
  '34.65#2': { nombre: 'MT Y COMBATE', desfase: 2, extras: COMBATE },
};
// Billetes de barco: los vende el tendero de ISLA SECUNDA desde ese momento de la historia (servidor/proyectos.mjs, deBarcos)
const BILLETES = { 'Mystic Ticket': 'e:k-celio-rubi', 'Aurora Ticket': 'e:k-celio-rubi' };
const PIDEN = new Set(['Prison Bottle', ...Object.keys(BILLETES)]); // en la mochila, para algún legendario (servidor/legendarios.mjs: `lleva`)
const HERBOLARIO = ['Energy Powder', 'Energy Root', 'Heal Powder', 'Revival Herb'];
// Premio por ganar: el nivel más alto del rival por esto (según la música del combate)
const PIERDE = 0.1; // la parte de tu dinero que pierdes si te quedas sin Pokémon o te rindes
const PREMIO = { gimnasio: 100, altoMando: 100, campeon: 200, jefe: 80, rival: 60, malo: 40, entrenador: 40 };
const BOLSILLO_CLAVE = 11, BOLSILLO_MT = 100;
const esEntero = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;

export const TIPOS_MOCHILA = new Set(['mochila']);

export class Mochila {
  constructor(juego, datos) {
    this.juego = juego;
    this.datos = datos;
    this.centros = new Map(); // lugar -> dónde apareces en su Centro Pokémon (o null si no tiene)
  }

  activa(j) { return Boolean(this.datos && this.juego.historiaDe(j)?.activa(j) && j.mochila instanceof Map); }

  existe(id) { const o = this.datos?.objetos[id]; return esEntero(id, 1, (this.datos?.objetos.length ?? 1) - 1) && Boolean(o?.en) && !/^\?+$/.test(o.en); }

  nombre(id) { return this.datos.nombreObj(id) || this.datos.enObj(id) || '?'; }

  // ------------------------------------------------------------ cargar y guardar

  // Al entrar (después de Historia.cargar): con cuenta y la historia, su mochila y su dinero
  cargar(j) {
    j.mochila = null;
    j.dinero = 0;
    j.repelente = 0;
    if (!this.datos || !this.juego.historiaDe(j)?.activa(j)) return;
    const c = j.cuenta, m = new Map();
    if (c.mochila && typeof c.mochila === 'object' && !Array.isArray(c.mochila)) {
      for (const [k, v] of Object.entries(c.mochila).slice(0, MAX_DISTINTOS)) {
        const id = Number(k);
        if (this.existe(id) && esEntero(v, 1, MAX_CANTIDAD)) m.set(id, v);
      }
    } else {
      for (const [en, n] of Object.entries(INICIAL)) { const id = this.datos.idObj(en); if (id > 0) m.set(id, n); }
    }
    j.mochila = m;
    j.dinero = esEntero(c.dinero, 0, MAX_DINERO) ? c.dinero : DINERO_INICIAL;
    // las MT de las medallas que ya tenías (las cuentas de antes de que los líderes las regalaran) y, en una región,
    // lo que regalan sus medallas (las MO)
    for (const n of j.historia?.medallas ?? []) this.darMT(j, n);
    for (const id of this.juego.historiaDe(j)?.regalos(j) ?? []) if (this.existe(id) && !m.has(id) && this.cabe(j, id, 1)) m.set(id, 1);
    this.programarAmuleto(j);
  }

  // ------------------------------------------------------------ el Amuleto Iris (se usa y dura 30 minutos)

  esAmuleto(id) { return this.datos?.enObj(id) === AMULETO; }

  usarAmuleto(j, id) {
    const tasa = this.juego.admin?.tasaShiny;
    if (!activarAmuleto(j)) return this.enviar(j, `Ya tienes el Amuleto Iris para ${minutos(restanteAmuleto(j))}: no se puede juntar más.`);
    this.quitar(j, id, 1);
    this.guardar(j);
    this.programarAmuleto(j);
    const queda = restanteAmuleto(j);
    this.juego.log?.(`${j.nombre} usó el Amuleto Iris (${minutos(queda)})`);
    return this.enviar(j, `¡Usaste el Amuleto Iris! Durante ${minutos(queda)} los POKéMON shiny saldrán ${MULT_AMULETO} veces más (${unoDe(probShiny(tasa, true))}).`);
  }

  // Avisa cuando se acaba (solo mientras estás conectado; el tiempo corre igual aunque no lo estés)
  programarAmuleto(j) {
    clearTimeout(j.relojAmuleto);
    const queda = restanteAmuleto(j);
    if (!queda) return;
    j.relojAmuleto = setTimeout(() => {
      if (restanteAmuleto(j)) return this.programarAmuleto(j);
      this.juego.enviar(j, { t: 'aviso', texto: 'Se acabó el efecto del Amuleto Iris.' });
      this.enviar(j);
    }, queda + 50);
    j.relojAmuleto.unref?.();
  }

  // El objeto MT (o MO) que enseña un movimiento (por su nombre en inglés), o 0
  mtDe(en) { return this.datos.reglas.mtDeMov.get(this.datos.idMov(en)) ?? 0; }

  // La MT que regala el líder de la medalla n. Devuelve el texto para avisar, o '' si ya la tenía o no existe.
  darMT(j, n) {
    const id = this.mtDe(MT_DE_MEDALLA[n]);
    if (!id || !(j.mochila instanceof Map) || j.mochila.has(id) || !this.cabe(j, id, 1)) return '';
    j.mochila.set(id, 1);
    return `¡Recibiste la ${this.nombre(id)} (${this.datos.nombreMov(this.datos.reglas.movDeMT.get(id))})! Enséñasela a tus POKéMON desde tu equipo.`;
  }

  // Un objeto que te dan (un paso de la historia, una medalla de la región): a la mochila y con aviso. Las MT y MO
  // no se repiten (no se gastan). true si se dio.
  regalar(j, id, n = 1) {
    if (!this.activa(j) || !this.existe(id)) return false;
    const mov = this.datos.reglas?.movDeMT?.get(id);
    if (mov !== undefined && j.mochila.has(id)) return false;
    const cuantos = mov !== undefined ? 1 : n;
    if (!this.cabe(j, id, cuantos)) return false;
    this.sumar(j, id, cuantos);
    this.guardar(j);
    this.enviar(j);
    const texto = mov !== undefined
      ? `¡Recibiste la ${this.nombre(id)} (${this.datos.nombreMov(mov)})! Enséñasela a tus POKéMON desde tu equipo.`
      : `¡Recibiste ${cuantos > 1 ? `${cuantos} × ` : ''}${this.nombre(id)}!`;
    this.juego.enviar(j, { t: 'aviso', texto });
    return true;
  }

  // Al ganar una medalla (lo llama Historia)
  alGanarMedalla(j, n) {
    if (!this.activa(j)) return;
    const texto = this.darMT(j, n);
    if (!texto) return;
    this.guardar(j);
    this.enviar(j);
    this.juego.enviar(j, { t: 'aviso', texto });
  }

  guardar(j) {
    if (!this.activa(j)) return;
    j.cuenta.mochila = Object.fromEntries(j.mochila);
    j.cuenta.dinero = j.dinero;
    this.juego.cuentas?.guardar();
  }

  alSalir(j) { clearTimeout(j.relojAmuleto); this.guardar(j); }

  // Te dan dinero en la historia
  pagar(j, cuanto) {
    if (!this.activa(j)) return;
    j.dinero = Math.min(MAX_DINERO, j.dinero + cuanto);
    this.guardar(j);
    this.enviar(j, '');
    this.juego.enviar(j, { t: 'aviso', texto: `¡Recibiste ${cuanto}$!` });
  }

  // Lo que se paga en la historia (la entrada del MUSEO): si no te alcanza, lo que traigas
  cobrar(j, cuanto) {
    if (!this.activa(j)) return;
    j.dinero -= Math.min(cuanto, j.dinero);
    this.guardar(j);
    this.enviar(j, '');
  }

  // Lo que se le manda al navegador: [[objeto, cantidad]] y el dinero (null de invitado)
  // y los segundos que le quedan al Amuleto Iris (0 si no está activo)
  estado(j) {
    if (!this.activa(j)) return null;
    const ticket = j.cuenta?.jefePapu?.ticket;
    return { objetos: [...j.mochila], dinero: j.dinero, amuleto: Math.ceil(restanteAmuleto(j) / 1000),
      ...(ticket ? { ticketPapu: { obj: ticket.obj, nombre: this.datos.nombreEspecie(ticket.sp) } } : {}) };
  }

  enviar(j, texto) {
    this.juego.enviar(j, { t: 'mochila', ...(this.estado(j) ?? { objetos: null, dinero: null }), texto });
    this.juego.mo?.enviar(j); // con la BICI se abre camino
  }

  sumar(j, id, n) { j.mochila.set(id, Math.min(MAX_CANTIDAD, (j.mochila.get(id) ?? 0) + n)); }

  quitar(j, id, n) {
    const r = (j.mochila.get(id) ?? 0) - n;
    if (r > 0) j.mochila.set(id, r); else j.mochila.delete(id);
  }

  cabe(j, id, n) { return (j.mochila.get(id) ?? 0) + n <= MAX_CANTIDAD && (j.mochila.has(id) || j.mochila.size < MAX_DISTINTOS); }

  // ------------------------------------------------------------ hablar con la enfermera y con los de la tienda

  // j le habla al NPC i (ya se revisó que está enfrente). true si era la enfermera o alguien de una tienda.
  hablar(j, i) {
    const s = this.juego.npcs.de(this.juego.mapaDe(j))[i], n = s?.n;
    if (!n || n.actor || (!n.tienda && !n.enfermera)) return false;
    if (j.pelea || !this.juego.historiaDe(j)) return true;
    if (this.juego.historiaDe(j).cine?.alHablar(j, n)) return true; // antes de vender, lo suyo (CÉSAR y la GS BALL)
    if (n.enfermera) this.centro(j);
    else this.tienda(j, n);
    return true;
  }

  dialogo(j, textos, extra) { this.juego.entrenadores.dialogo(j, textos, extra); }

  centro(j) {
    this.dialogo(j, ['¡Hola! ¡Bienvenido al CENTRO POKéMON!', 'Aquí curamos a tus POKéMON hasta dejarlos como nuevos. ¿Quieres que los cure?'],
      { opciones: ['SÍ', 'NO'], seguir: true });
    j.historiaEspera = { tipo: 'centro', mapa: j.mapa, hasta: Date.now() + ESPERA_MS };
  }

  // El Centro Pokémon de un lugar (un pueblo o ciudad): { mapa, x, y, dir, lugar } parado frente a la enfermera, o null
  centroDe(lugar) {
    if (typeof lugar !== 'string' || !lugar) return null;
    if (!this.centros.has(lugar)) {
      let r = null;
      for (const m of this.juego.mapas.values()) {
        if (m.lugar !== lugar) continue;
        const n = (m.npcs ?? []).find((q) => q?.enfermera);
        const p = n && this.frenteA(m, n);
        if (p) { r = { mapa: m.id, ...p, lugar }; break; }
      }
      this.centros.set(lugar, r);
    }
    return this.centros.get(lugar);
  }

  // Dónde pararse para hablarle a ese NPC (también por encima del mostrador): primero debajo de él, mirándolo
  frenteA(m, n) {
    const lados = [[0, 1, 2], [0, -1, 1], [1, 0, 3], [-1, 0, 4]]; // [dx, dy, hacia dónde miras]
    for (const [dx, dy, dir] of lados) {
      for (const k of [2, 1]) {
        const x = n.x + dx * k, y = n.y + dy * k;
        if (celda(m, x, y) === null || !puedePisar(m, x, y, 0) || m.mostradoresSet?.has(y * m.ancho + x)) continue;
        const [tx, ty] = casillaDeEnfrente(m, x, y, dir);
        if (tx === n.x && ty === n.y) return { x, y, dir };
      }
    }
    return null;
  }

  // Llegaste a un mapa (lo llama Historia.alLlegar): si es un Centro Pokémon, o un pueblo que tiene uno, ahí
  // vuelves si te quedas sin Pokémon
  alLlegar(j, mapa) {
    if (!this.activa(j) || !mapa?.lugar || fueraDeTuRegion(j, mapa)) return; // (la Isla Coliseo no es tu Centro)
    const c = this.centroDe(mapa.lugar), antes = j.cuenta.centro;
    if (!c || (antes?.mapa === c.mapa && antes.lugar === c.lugar)) return;
    j.cuenta.centro = { ...c };
    this.juego.cuentas?.guardar();
  }

  // La respuesta (la pasa Historia.seguir): opcion 0 = sí
  seguirCentro(j, m) {
    j.historiaEspera = null;
    if (m.opcion !== 0) return this.dialogo(j, ['¡Esperamos volver a verte!']);
    this.curar(j);
    if (this.activa(j) && !fueraDeTuRegion(j, this.juego.mapaDe(j))) { // aquí vuelves si te quedas sin Pokémon
      j.cuenta.centro = { mapa: j.mapa, x: j.x, y: j.y, dir: j.dir, lugar: this.juego.mapaDe(j)?.lugar ?? null };
      this.juego.cuentas?.guardar();
    }
    this.juego.enviar(j, { t: 'curados' }); // la musiquita del Centro
    this.dialogo(j, ['Muy bien. Ten un poco de paciencia. Será sólo un momento.', '¡Gracias por esperar! Tus POKéMON se han recuperado por completo.', '¡Esperamos volver a verte!']);
  }

  // Cura a todo el equipo (y lo que está en la caja ya está curado)
  curar(j) {
    if (!j.equipo.some((s) => s.ps !== undefined || s.estado || s.pp)) return;
    j.equipo = sinSalud(j.equipo);
    this.juego.historiaDe(j)?.guardarEquipo(j);
    this.juego.enviar(j, { t: 'equipo_ok', equipo: j.equipo, desde: 'curar' });
  }

  tienda(j, n) {
    if (!this.activa(j)) return this.dialogo(j, ['¡Hola! Para comprar necesitas entrar con tu cuenta. (De invitado tienes de todo en la mochila de las peleas.)']);
    const herbolario = (n.textos || []).some((t) => /HERBOLARIO/i.test(t));
    const catalogo = this.juego.hallazgos?.loQueVende(j.mapa, n.i) ?? [];
    const puesto = ALMACENES[`${j.mapa}#${n.i}`], ahora = Date.now(), hora = Math.floor(ahora / HORA);
    const base = this.catalogoTienda(j, catalogo, herbolario, n.maquina);
    const ids = puesto ? this.almacen(puesto, base, hora) : new Map(base);
    const rota = puesto?.desfase !== undefined;
    j.tienda = { mapa: j.mapa, ids, hasta: ahora + TIENDA_MS, cambioMT: rota ? (hora + 1) * HORA : null };
    const nombre = puesto?.nombre ?? (n.maquina ? 'MÁQUINA' : herbolario ? 'HERBOLARIO' : this.nombreTienda(base));
    const minutosMT = rota ? Math.ceil((j.tienda.cambioMT - ahora) / 60000) : undefined;
    this.juego.enviar(j, { t: 'tienda', nombre, venta: [...ids], minutosMT, ...this.estado(j) });
  }

  almacen(puesto, base, hora) {
    const venta = new Map();
    if (puesto.desfase !== undefined) {
      // Solo MT con precio que no procedan de las medallas ni del catálogo general. Nunca MO.
      const candidatas = [...this.datos.reglas.movDeMT].filter(([id, mov]) =>
        /^TM\d+$/.test(this.datos.enObj(id)) && !MT_FIJAS.has(this.datos.mov(mov)?.en) && this.sirve(id));
      const inicio = (hora + puesto.desfase) * MT_POR_TURNO;
      for (let i = 0; i < Math.min(candidatas.length, MT_POR_TURNO); i++) {
        const [id] = candidatas[(inicio + i) % candidatas.length];
        venta.set(id, this.precio(id));
      }
    }
    for (const [id, precio] of base) venta.set(id, precio);
    this.agregarProductos(venta, puesto.extras ?? []);
    if (puesto.mentas) this.agregarProductos(venta, ['Ability Capsule', 'Ability Patch']);
    if (puesto.tera || puesto.mentas) {
      const sufijo = puesto.tera ? ' Tera Shard' : ' Mint';
      this.agregarProductos(venta, this.datos.objetos.filter(o => o?.en?.endsWith(sufijo)).map(o => o.en));
    }
    if (puesto.mega) this.agregarMegapiedras(venta);
    return venta;
  }

  agregarMegapiedras(venta) {
    const piedras = [...this.datos.megapiedras].filter(id => this.sirve(id));
    piedras.sort((a, b) => this.nombre(a).localeCompare(this.nombre(b), 'es'));
    for (const id of piedras) venta.set(id, this.precio(id));
  }

  nombreTienda(lista) {
    const id = lista[0]?.[0];
    if (this.datos.megapiedras?.has(id)) return 'MEGAPIEDRAS';
    const en = this.datos.enObj(id);
    if (en?.endsWith(' Tera Shard')) return 'TERALITOS';
    if (en?.endsWith(' Gem')) return 'GEMAS';
    if (en === 'Ability Capsule') return 'MENTAS Y HABILIDAD';
    if (en === 'Macho Brace') return 'ENTRENAMIENTO';
    if (en === 'HP Up' || en === 'Protein') return 'VITAMINAS';
    if (en === 'Water Stone') return 'EVOLUCIÓN';
    return 'TIENDA';
  }

  catalogoTienda(j, catalogo, herbolario, maquina) {
    const entradas = catalogo.map(v => Array.isArray(v) ? v : [v, this.precio(v)]);
    const nombres = entradas.map(([id]) => this.datos.enObj(id));
    const venta = new Map(entradas.filter(([id]) => {
      const requisito = BILLETES[this.datos.enObj(id)];
      return this.sirve(id) && (!requisito || this.juego.historiaDe(j)?.hecho(j, requisito));
    }));
    if (maquina) return [...venta];
    if (nombres.every(en => BILLETES[en])) return [...venta, ...this.listaTienda(j, herbolario)];
    // Los antiguos puestos de IV y caramelos de Portual, Carmín y Trigal pasan a vender megapiedras.
    if (nombres.includes('IV Max')) this.agregarMegapiedras(venta);
    if (!venta.size) this.agregarProductos(venta, ALTERNATIVAS[nombres[0]] ?? []);
    this.agregarProductos(venta, MEDICINAS_COMUNES);
    return [...venta];
  }

  agregarProductos(venta, nombres) {
    for (const en of nombres) {
      const id = this.datos.idObj(en);
      if (!venta.has(id) && this.sirve(id)) venta.set(id, this.precio(id));
    }
  }

  // Los vendedores con catálogo propio usan los mismos límites que la tienda general.
  sirve(id) {
    const en = this.datos.enObj(id);
    if (!this.existe(id) || sinVenta(en) || !(this.precio(id) > 0)) return false;
    return Boolean(this.datos.equipablesSet.has(id) || MEDICINAS[en] || REPELENTES[en] || esBall(en) || PIDEN.has(en) || esMejora(this.datos, id)
      || this.datos.reglas.movDeMT.has(id) || evolutivos(this.datos).has(id));
  }

  // [[objeto, precio]] de lo que se vende aquí
  listaTienda(j, herbolario = false) {
    const medallas = j.historia?.medallas?.length ?? 0;
    const nombres = herbolario ? HERBOLARIO : TIENDA.filter(([m]) => medallas >= m).flatMap(([, l]) => l);
    const ids = nombres.map((en) => this.datos.idObj(en));
    const venta = new Map(ids.filter(id => id > 0 && this.precio(id) > 0 && !sinVenta(this.datos.enObj(id))).map(id => [id, this.precio(id)]));
    this.agregarProductos(venta, MEDICINAS_COMUNES);
    if (!herbolario) {
      this.agregarProductos(venta, LOCALES.get(j.mapa) ?? []);
      for (const [min, movimientos] of TIENDA_MT) if (medallas >= min) for (const mov of movimientos) {
        const id = this.mtDe(mov);
        if (id > 0 && this.precio(id) > 0) venta.set(id, this.precio(id));
      }
    }
    return [...venta];
  }

  precio(id) { return this.esAmuleto(id) ? 10000 : this.datos.precio(id); }

  enTienda(j) { const t = j.tienda; return Boolean(t && t.mapa === j.mapa && t.hasta > Date.now() && !j.pelea); }

  comprar(j, id, n) {
    if (!this.enTienda(j)) return this.enviar(j, 'Ya no estás en la tienda.');
    if (!j.tienda.ids.has(id) || sinVenta(this.datos.enObj(id)) || !esEntero(n, 1, MAX_COMPRA)) return this.enviar(j, 'Eso no se vende aquí.');
    if (this.datos.bolsillo(id) === BOLSILLO_MT) { // una MT no se gasta: con una basta
      if (j.tienda.cambioMT && Date.now() >= j.tienda.cambioMT) return this.enviar(j, 'Cambiaron las MT. Vuelve a hablar con el vendedor.');
      if (j.mochila.has(id)) return this.enviar(j, 'Ya tienes esa MT: sirve todas las veces que quieras.');
      n = 1;
    }
    if (this.datos.bolsillo(id) === BOLSILLO_CLAVE && !this.esAmuleto(id)) { // un objeto clave se tiene o no se tiene (el amuleto se gasta)
      if (j.mochila.has(id)) return this.enviar(j, `Ya tienes ${this.nombre(id)}.`);
      n = 1;
    }
    const total = j.tienda.ids.get(id) * n;
    if (total > j.dinero) return this.enviar(j, 'No te alcanza el dinero.');
    if (!this.cabe(j, id, n)) return this.enviar(j, 'No te cabe en la mochila.');
    j.dinero -= total;
    this.sumar(j, id, n);
    let texto = `Aquí tienes: ${n} × ${this.nombre(id)}. ¡Gracias!`;
    const premier = this.datos.idObj('Premier Ball');
    if (this.datos.enObj(id) === 'Poké Ball' && n >= 10 && premier > 0 && this.cabe(j, premier, Math.floor(n / 10))) {
      this.sumar(j, premier, Math.floor(n / 10));
      texto += ` Y de regalo, ${Math.floor(n / 10)} × ${this.nombre(premier)}.`;
    }
    this.guardar(j);
    this.enviar(j, texto);
  }

  vendible(id) {
    const b = this.datos.bolsillo(id);
    return precioVenta(id, this.datos.precio(id)) > 0 && b !== BOLSILLO_CLAVE && b !== BOLSILLO_MT;
  }

  vender(j, id, n) {
    if (!this.enTienda(j)) return this.enviar(j, 'Ya no estás en la tienda.');
    if (!esEntero(n, 1, MAX_CANTIDAD) || (j.mochila.get(id) ?? 0) < n) return this.enviar(j, 'No tienes tantos.');
    if (!this.vendible(id)) return this.enviar(j, 'Eso no lo podemos comprar.');
    const paga = precioVenta(id, this.datos.precio(id)) * n;
    this.quitar(j, id, n);
    j.dinero = Math.min(MAX_DINERO, j.dinero + paga);
    this.guardar(j);
    this.enviar(j, `Vendiste ${n} × ${this.nombre(id)} por ${paga}$.`);
  }

  // ------------------------------------------------------------ usar, dar, quitar y tirar (fuera de las peleas)

  mensaje(j, m) {
    if (!this.activa(j)) return this.juego.error(j, 'mochila', 'La mochila es de la historia (entra con tu cuenta).');
    if (j.pelea || j.trato) return this.enviar(j, 'Ahora no puedes usar la mochila.');
    const id = m.obj;
    if (m.accion === 'quitar') return this.quitarObjeto(j, m.i);
    if (!this.existe(id)) return this.enviar(j, 'Ese objeto no existe.');
    if (m.accion === 'comprar') return this.comprar(j, id, m.n);
    if (m.accion === 'vender') return this.vender(j, id, m.n);
    if (!(j.mochila.get(id) > 0)) return this.enviar(j, 'No te queda.');
    if (m.accion === 'usar') return this.usar(j, id, m.i);
    if (m.accion === 'dar') return this.dar(j, id, m.i);
    if (m.accion === 'tirar') {
      if ([BOLSILLO_CLAVE, BOLSILLO_MT].includes(this.datos.bolsillo(id))) return this.enviar(j, '¡Eso es muy importante como para tirarlo!');
      if (!esEntero(m.n, 1, j.mochila.get(id))) return this.enviar(j, 'No tienes tantos.');
      this.quitar(j, id, m.n);
      this.guardar(j);
      return this.enviar(j, `Tiraste ${m.n} × ${this.nombre(id)}.`);
    }
    return this.enviar(j, 'No sé hacer eso.');
  }

  psMax(s) { return calcularStats(this.datos.especie(s.especie).b, s.nivel, s.ivs, s.evs, s.naturaleza).ps; }

  // Guarda el equipo cambiado (ya validado) y la mochila, y se los manda al navegador
  listo(j, equipo, texto) {
    j.equipo = equipo;
    this.juego.historiaDe(j)?.guardarEquipo(j);
    this.juego.enviar(j, { t: 'equipo_ok', equipo: j.equipo, desde: 'mochila' });
    this.guardar(j);
    this.enviar(j, texto);
  }

  usar(j, id, i) {
    const en = this.datos.enObj(id), nombre = this.nombre(id);
    if (REPELENTES[en]) {
      if (j.repelente > 0) return this.enviar(j, 'Todavía dura el efecto del anterior.');
      j.repelente = REPELENTES[en];
      this.quitar(j, id, 1);
      this.guardar(j);
      return this.enviar(j, `¡Usaste ${nombre}! Los POKéMON salvajes no saldrán en ${j.repelente} pasos.`);
    }
    if (en === AMULETO) return this.usarAmuleto(j, id);
    if (BICIS.includes(en)) { // (montarte en ella: lo mismo que la tecla U)
      const antes = Boolean(j.bici);
      this.juego.mo.montar(j, !antes);
      return this.enviar(j, Boolean(j.bici) === antes ? '' : `Te ${antes ? 'bajaste de' : 'montaste en'} la BICI. También puedes con la tecla U.`);
    }
    if (CANAS[en]) { const no = this.juego.hallazgos?.pescar(j, en); if (no) this.juego.enviar(j, { t: 'aviso', texto: no }); return undefined; }
    if (!esEntero(i, 0, j.equipo.length - 1)) return this.enviar(j, 'Elige a qué POKéMON.');
    const s = j.equipo[i], quien = this.datos.nombreEspecie(s.especie);
    if (MEDICINAS[en]) {
      const max = this.psMax(s), ps = s.ps ?? max;
      const r = efectoMedicina(MEDICINAS[en], { ps, max, estado: s.estado ?? null });
      if (!r) return this.enviar(j, 'No tendría ningún efecto.');
      const nuevo = { ...s };
      delete nuevo.ps; delete nuevo.estado;
      if (r.ps < max) nuevo.ps = r.ps;
      if (r.estado) nuevo.estado = r.estado;
      const texto = r.ps > ps ? (ps === 0 ? `¡${quien} se recuperó!` : `¡${quien} recuperó ${r.ps - ps} PS!`) : `¡${quien} ya no sufre problemas de estado!`;
      return this.cambiar(j, i, nuevo, id, texto);
    }
    if (en === 'Rare Candy') return this.caramelo(j, i, id);
    if (esMejora(this.datos, id)) return this.mejorar(j, i, id);
    const evo = porObjeto(this.datos, s, id);
    if (evo) {
      if (!this.cambiar(j, i, this.evolucionado(s, evo), id, `¡${quien} evolucionó en ${this.datos.nombreEspecie(evo)}!`)) return undefined;
      return this.juego.social?.atrapar(j, [evo]);
    }
    if (this.datos.bolsillo(id) === 6 || evolutivos(this.datos).has(id)) return this.enviar(j, 'No tendría ningún efecto.');
    const mov = this.datos.reglas.movDeMT.get(id);
    if (mov) return this.ensenar(j, i, id, mov);
    return this.enviar(j, 'Esto todavía no se puede usar aquí.');
  }

  // Usar una MT: se lo enseña si le cabe (si ya sabe cuatro, se cambia desde el equipo). La MT no se gasta.
  ensenar(j, i, id, mov) {
    const s = j.equipo[i], quien = this.datos.nombreEspecie(s.especie), nombre = this.datos.nombreMov(mov);
    if (s.movimientos.includes(mov)) return this.enviar(j, `${quien} ya conoce ${nombre}.`);
    if (!this.datos.reglas.aprende(s.especie).has(mov)) return this.enviar(j, `${quien} no puede aprender ${nombre}.`);
    if (s.movimientos.length >= 4) return this.enviar(j, `${quien} ya conoce cuatro movimientos. Abre tu equipo (E) y cambia uno por ${nombre} en MOVIMIENTOS.`);
    const equipo = [...j.equipo];
    equipo[i] = { ...s, movimientos: [...s.movimientos, mov] };
    this.listo(j, equipo, `¡${quien} aprendió ${nombre}!`);
  }

  // Cambia el Pokémon i por `nuevo` (si el equipo sigue valiendo) y gasta el objeto
  cambiar(j, i, nuevo, id, texto) {
    const equipo = [...j.equipo];
    equipo[i] = nuevo;
    const r = validarEquipo(this.datos, equipo);
    if (r.error) { this.enviar(j, 'No tendría ningún efecto.'); return false; }
    if (this.datos.bolsillo(id) !== BOLSILLO_CLAVE) this.quitar(j, id, 1); // (los pergaminos de KUBFU son objetos clave: no se gastan)
    this.listo(j, r.equipo, texto);
    return true;
  }

  // Vitaminas, mentas, chapas, caramelos de experiencia... (servidor/mejoras.mjs)
  mejorar(j, i, id) {
    const s = j.equipo[i], h = this.juego.historiaDe(j), quien = s.mote || this.datos.nombreEspecie(s.especie), e = this.datos.especie(s.especie);
    const r = mejorar(this.datos, s, id, { quien, tope: topeDe(j.region, j.historia?.medallas?.length ?? 0, h?.esCampeon?.(j) === true) });
    if (!r) return this.enviar(j, 'No tendría ningún efecto.');
    if (s.ps !== undefined) r.set.ps = s.ps === 0 ? 0 : Math.max(1, s.ps + this.psMax(r.set) - this.psMax(s)); // los PS que gana se le suman
    if (generoDe(e, r.set) !== generoDe(e, s)) r.set.genero = generoDe(e, s); // (sale de los IV y la naturaleza: que no cambie)
    if (this.cambiar(j, i, r.set, id, r.texto) && r.sube) this.juego.evoluciones?.ofrecer(j, i);
    return undefined;
  }

  // La especie nueva, con los movimientos que puede aprender (si ninguno, los de su nivel) y los PS en proporción
  evolucionado(s, destino) {
    const e = this.datos.especie(destino);
    let movimientos = s.movimientos.filter((m) => this.datos.aprende[destino]?.has(m));
    if (!movimientos.length) movimientos = movsPorNivel(this.datos, destino, s.nivel);
    const n = { ...s, especie: destino, movimientos, habilidad: e.h[s.habilidad] ? s.habilidad : 0 };
    if (s.ps !== undefined) n.ps = Math.max(s.ps === 0 ? 0 : 1, Math.round((s.ps / this.psMax(s)) * this.psMax(n)));
    return n;
  }

  // Caramelo Raro: un nivel más (los PS que gana se le suman), el movimiento de ese nivel si le cabe y, si toca,
  // la evolución por nivel (que se pregunta: servidor/evoluciones.mjs)
  caramelo(j, i, id) {
    const s = j.equipo[i], e = this.datos.especie(s.especie), quien = this.datos.nombreEspecie(s.especie);
    if (s.nivel >= NIVEL_MAX) { // al 100 ya no sube, pero sirve para volver a preguntar la evolución que se canceló
      if (this.juego.evoluciones?.ofrecer(j, i)) return this.enviar(j, `¡Le diste ${this.nombre(id)} a ${quien}!`);
      return this.enviar(j, 'No tendría ningún efecto.');
    }
    const n = { ...s, nivel: s.nivel + 1, exp: expParaNivel(curvaDe(e), s.nivel + 1) };
    if (s.ps !== undefined) n.ps = s.ps + this.psMax(n) - this.psMax(s);
    const textos = [`¡${quien} subió al nivel ${n.nivel}!`];
    for (const [m, nv] of e.nv || []) {
      if (nv !== n.nivel || !(m > 0) || n.movimientos.includes(m) || !this.datos.aprende[n.especie]?.has(m)) continue;
      if (n.movimientos.length < 4) { n.movimientos = [...n.movimientos, m]; textos.push(`¡Aprendió ${this.datos.nombreMov(m)}!`); }
      else textos.push(`Quiere aprender ${this.datos.nombreMov(m)} (cámbialo en tu equipo, E).`);
    }
    if (this.cambiar(j, i, n, id, textos.join(' '))) this.juego.evoluciones?.ofrecer(j, i);
  }

  // Darle un objeto para que lo lleve (el que llevaba vuelve a la mochila)
  dar(j, id, i) {
    if (!this.datos.equipablesSet.has(id)) return this.enviar(j, 'Eso no se puede llevar.');
    if (!esEntero(i, 0, j.equipo.length - 1)) return this.enviar(j, 'Elige a qué POKéMON.');
    const s = j.equipo[i], antes = s.objeto;
    if (antes && !this.cabe(j, antes, 1)) return this.enviar(j, 'No te cabe en la mochila lo que lleva.');
    const equipo = [...j.equipo];
    equipo[i] = { ...s, objeto: id };
    this.quitar(j, id, 1);
    if (antes) this.sumar(j, antes, 1);
    const quien = this.datos.nombreEspecie(s.especie);
    this.listo(j, equipo, `${quien} ahora lleva ${this.nombre(id)}.${antes ? ` Guardaste ${this.nombre(antes)} en la mochila.` : ''}`);
  }

  quitarObjeto(j, i) {
    if (!esEntero(i, 0, j.equipo.length - 1) || !j.equipo[i].objeto) return this.enviar(j, 'No lleva nada.');
    const s = j.equipo[i];
    if (!this.cabe(j, s.objeto, 1)) return this.enviar(j, 'No te cabe en la mochila.');
    const equipo = [...j.equipo];
    equipo[i] = { ...s, objeto: 0 };
    this.sumar(j, s.objeto, 1);
    this.listo(j, equipo, `Guardaste ${this.nombre(s.objeto)} en la mochila.`);
  }

  // Al cambiar el equipo en el editor (la historia): los objetos que llevan salen de la mochila y los que quitas
  // vuelven a ella. Devuelve el motivo si no se puede (y no toca nada) o null (y ya movió los objetos).
  revisarObjetos(j, nuevo) {
    if (!this.activa(j)) return null;
    const cuenta = (eq) => { const c = new Map(); for (const s of eq) if (s.objeto) c.set(s.objeto, (c.get(s.objeto) ?? 0) + 1); return c; };
    const antes = cuenta(j.equipo), ahora = cuenta(nuevo);
    for (const [id, n] of ahora) {
      const falta = n - (antes.get(id) ?? 0);
      if (falta > 0 && (j.mochila.get(id) ?? 0) < falta) return `No tienes ${this.nombre(id)} en la mochila.`;
    }
    for (const [id, n] of ahora) { const falta = n - (antes.get(id) ?? 0); if (falta > 0) this.quitar(j, id, falta); }
    for (const [id, n] of antes) { const sobra = n - (ahora.get(id) ?? 0); if (sobra > 0) this.sumar(j, id, sobra); }
    this.guardar(j);
    this.enviar(j);
    return null;
  }

  // ------------------------------------------------------------ al terminar una pelea

  // ¿Se gana o se pierde dinero en esa pelea? (aparte: no es tu equipo, sino el de un concurso; ni en los retos entre jugadores)
  apuesta(j, pelea) { return !pelea.aparte && this.activa(j) && ['salvaje', 'entrenador'].includes(pelea.tipo); }
  multa(j) { return Math.floor(j.dinero * PIERDE); }

  // Los textos del final (los pone Peleas antes de mandar los últimos eventos): el premio por ganarle a un
  // entrenador o lo que pierdes si no te queda nadie o te rindes. Se calcula aquí y se aplica en alTerminar.
  textosFin(pelea) {
    const b = pelea.b, r = [];
    pelea.jugadores.forEach((j, lado) => {
      if (!j || !this.apuesta(j, pelea)) return;
      if (pelea.tipo === 'entrenador' && !pelea.jefePapu && b.ganador === lado && b.resultado === 'debilitados') {
        const nivel = Math.max(...b.lados[1 - lado].equipo.map((p) => p.nivel));
        const premio = (PREMIO[pelea.estilo] ?? PREMIO.entrenador) * nivel;
        pelea.premios = { ...pelea.premios, [lado]: premio };
        r.push({ e: 'txt', t: `¡${j.nombre} recibió ${premio}$ por ganar!` });
      }
      if (b.lados[lado].equipo.every((p) => p.ps <= 0)) {
        const pierde = this.multa(j);
        pelea.apagones = { ...pelea.apagones, [lado]: pierde };
        r.push({ e: 'txt', t: `¡A ${j.nombre} no le quedan POKéMON que puedan luchar!` });
        if (pierde) r.push({ e: 'txt', t: `${j.nombre} perdió ${pierde}$ en el apuro...` });
        r.push({ e: 'txt', t: '...y corrió a ponerlos a salvo.' });
      } else if (b.resultado === 'rendicion' && b.ganador !== lado) { // te quedas donde estás, pero también cuesta
        const pierde = this.multa(j);
        pelea.rendidos = { ...pelea.rendidos, [lado]: pierde };
        if (pierde) r.push({ e: 'txt', t: `${j.nombre} perdió ${pierde}$ por rendirse.` });
      }
    });
    return r;
  }

  // Después de guardar el equipo: el dinero, lo que se gastó de la mochila y, si no te quedó nadie, al Centro
  // Pokémon. textos: lo que dice la historia al perder (se dice ya en el Centro).
  alTerminar(j, pelea, lado, textos = []) {
    if (!this.activa(j)) return false;
    const premio = pelea.premios?.[lado] ?? 0, pierde = pelea.apagones?.[lado], rendido = pelea.rendidos?.[lado] ?? 0;
    if (rendido) j.dinero = Math.max(0, j.dinero - rendido);
    if (premio) j.dinero = Math.min(MAX_DINERO, j.dinero + premio);
    if (pierde === undefined) {
      if (premio || rendido || pelea.b.lados[lado].gasto) { this.guardar(j); this.enviar(j); }
      return false;
    }
    j.dinero = Math.max(0, j.dinero - pierde);
    this.guardar(j);
    this.apagon(j, textos);
    return true;
  }

  // ¿Se puede aparecer en ese Centro guardado? (el mapa sigue siendo de ese lugar y ya se puede entrar)
  centroVale(j, c) {
    const m = c && typeof c.mapa === 'string' ? this.juego.mapas.get(c.mapa) : null, h = this.juego.historiaDe(j);
    return Boolean(m && c.lugar === m.lugar && esEntero(c.x, 0, m.ancho - 1) && esEntero(c.y, 0, m.alto - 1) && puedePisar(m, c.x, c.y, 0)
      && h?.puedeEntrar(j, m) !== false && h?.conectado(j, m) !== false);
  }

  // El último Centro al que se puede volver: el anotado o el del último pueblo que conociste (null si ninguno)
  ultimoCentro(j) {
    const c = j.cuenta?.centro;
    if (this.centroVale(j, c)) return c;
    return [...(j.historia?.visitados ?? [])].reverse().map((l) => this.centroDe(l)).find((q) => this.centroVale(j, q)) ?? null;
  }

  // Sin Pokémon: se curan y apareces en el último Centro Pokémon donde estuviste (o el del último pueblo con
  // Centro por el que pasaste). Las cuentas de antes, que no lo tienen anotado: el del último pueblo que
  // conocieron. Sin ninguno, en tu casa.
  apagon(j, textos = []) {
    this.curar(j);
    const h = this.juego.historiaDe(j);
    const c = this.ultimoCentro(j);
    const m = c ? this.juego.mapas.get(c.mapa) : null;
    const vale = Boolean(m);
    if (vale) this.juego.teletransportar(j, m.id, c.x, c.y, esEntero(c.dir, 1, 4) ? c.dir : 2);
    else h?.llevar(j, 'casa');
    this.enviar(j);
    this.dialogo(j, [...textos, vale ? 'Tus POKéMON se han recuperado por completo. ¡Ten más cuidado!' : '[FAMILIA]: ¡Qué susto! Ya descansaron tus POKéMON. ¡Ten más cuidado!']);
  }

  // Un paso en la hierba: true si el repelente lo espanta
  repele(j) {
    if (!(j.repelente > 0)) return false;
    j.repelente--;
    if (!j.repelente) this.juego.enviar(j, { t: 'aviso', texto: 'Se acabó el efecto del repelente.' });
    return true;
  }
}

export { MAX_EQUIPO, puedePelear };
