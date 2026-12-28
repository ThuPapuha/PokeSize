import { mudanza } from './mudanza.mjs';
// Saca de TU ROM de Pokémon Quetzal los mapas, sprites, música y sonidos que usa la app y los
// guarda en app/datos/. La ROM solo se lee (nunca se copia). app/datos/ no se sube a git.
//
// Uso:  node herramientas/extraer.mjs "C:\ruta\a\PokemonQuetzal.gba" [mapas...] [--solo-mapas] [--solo-gritos]
//       mapas = grupo.número (por defecto los tres pueblos del inicio y sus rutas); también salen los interiores
//       a los que se entra por sus puertas (casas, Centro Pokémon, tienda, gimnasio...).
//       --solo-mapas rehace mapas, NPCs y música, nada más.
//       --solo-gritos rehace los gritos de los Pokémon, nada más.
//       --solo-mo saca el sprite de SURF y marca las cascadas, bordillos, suelo seco y obstáculos de MO en los mapas de Kanto, Johto y Hoenn que ya están
//       (se puede correr con el servidor andando).
//       --solo-cambiados rehace los mapas que la ROM cambia con la historia (CAMBIADOS en mapas.mjs: el PILAR CELESTE) y
//       los dibujos de los de al lado, sin tocar sus personajes (se puede correr con el servidor andando).
//       --solo-seguidores saca los POKéMON chiquitos que te siguen al caminar (datos/seguidores; se puede correr con el
//       servidor andando; usa datos/combate/especies.json).
//       --solo-shiny saca los POKéMON con sus colores shiny: los de combate (datos/pokemon-shiny) y los que te siguen
//       (datos/seguidores/<gráfico>s.png); se puede correr con el servidor andando.
//       --solo-combate rehace los datos de combate (especies, movimientos...), los iconos de objetos, las piezas y letras de la
//       ventana de pelea y los entrenadores de frente, sin tocar mapas, sprites ni animaciones (con el servidor andando también).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Rom } from './rom.mjs';
import {
  buscarGrupos, leerMapa, leerConexiones, dibujarMapa, bloqueEn, nombreBonito, comportamiento, metatile,
  leerWarps, usoWarp, llegadaWarp, CAMBIADOS, buscarTablaPuertas, dibujarPuerta, banderasMapa, MB, MAPA_DINAMICO, CUADROS_PUERTA,
} from './mapas.mjs';
import { Imagen } from './rom.mjs';
import {
  leerMovimientos, leerEspecies, marcarElegibles, leerTablas, leerEncuentros, leerTablasSalvajes, extraerSprites, extraerSpritesShiny, extraerIconosShiny, extraerIconosObjetos,
} from './pokemon.mjs';
import { extraerPersonajes } from './personajes.mjs';
import { buscarTablaCanciones, buscarModoSonido, leerCancion, Banco } from './musica.mjs';
import { extraerGritos } from './gritos.mjs';
import { juntarGritosRed } from './gritosRed.mjs';
import { extraerInterfaz, escribirFuentesWeb } from './interfaz.mjs';
import { extraerEspaldas } from './espaldas.mjs';
import { extraerRivales } from './rivales.mjs';
import { agregarArte, agregarPersonajes } from './arte.mjs';
import { extraerSeguidores, especiesPorGrafico } from './seguidores.mjs';
import { extraerMarcos, marcoAmpliado, NUM_MARCOS } from './marcos.mjs';
import { extraerRegion } from './region.mjs';
import { extraerIniciales } from './iniciales.mjs';
import { extraerSurf } from './surf.mjs';
import { escribirBici } from './bici.mjs';
import { escribirEfectosCampo } from './efectosCampo.mjs';
import { graficosHistorias } from './spritesHistoria.mjs';
import { extraerInfoObjetos } from './objetosInfo.mjs';
import { extraerAnimaciones } from './animaciones.mjs';
import { HojaNpcs, leerNpcs, leerCarteles, OBSTACULOS } from './npcs.mjs';
import { banderasIniciales } from './guiones.mjs';
import { generarMayab } from './mayab.mjs';
import { escribirHabitat } from './habitat.mjs';
import { detallarMapa, REGIONES_DETALLES } from './detalles.mjs';
import { hallarMapas } from './hallazgos.mjs';
import { nombrar } from './cinematicas.mjs';
import { cargarDatos } from '../servidor/combate/datos.mjs';
import { escribirAnimMapa, escribirIndiceAnimados } from './animMapas.mjs';
import { acertijar, REGIONES_ACERTIJOS } from './acertijos.mjs';
import { escribirAtlas } from './atlas.mjs';
import { leerSecciones, catalogoRegiones, nombreLugar } from './regiones.mjs';
import { armarDisenos, ISLAS, GRUPO_ISLAS } from './disenos/index.mjs';
import { prepararMapa, puedePisar } from '../publico/reglas.js';

// casillas dibujadas alrededor de cada mapa (mapas conectados o el borde): lo que ve la cámara con la ventana
// a pantalla completa; el navegador nunca muestra más que esto
const MARGEN = 24;
const AQUI = path.dirname(fileURLToPath(import.meta.url));
const DATOS = path.join(AQUI, '..', 'datos');

// Efectos de sonido del juego que usa la app (números de canción de Esmeralda)
const EFECTOS = {
  conexion: 2, // SE_PC_LOGIN: entra un amigo
  desconexion: 3, // SE_PC_OFF: sale un amigo
  seleccion: 5, // SE_SELECT: elegir personaje, botones
  ventana: 6, // SE_WIN_OPEN: abrir el chat
  choque: 7, // SE_WALL_HIT: chocar con una pared
  salto: 10, // SE_LEDGE: saltar un bordillo
  puerta: 8, // SE_DOOR: abrir una puerta
  salida: 9, // SE_EXIT: salir por la alfombra o subir escaleras
  puertaCorrediza: 18, // SE_SLIDING_DOOR: puertas automáticas (Centro Pokémon, tienda)
  noMuyEficaz: 12, // SE_NOT_EFFECTIVE
  eficaz: 13, // SE_EFFECTIVE
  muyEficaz: 14, // SE_SUPER_EFFECTIVE
  pokeball: 15, // SE_BALL_OPEN: sale un Pokémon
  debilitado: 16, // SE_FAINT
  huir: 17, // SE_FLEE
  usarObjeto: 1, // SE_USE_ITEM: usar una medicina
  tienda: 95, // SE_SHOP: comprar y vender
  admiracion: 21, // SE_PIN: el ¡! (te vio un entrenador, salió un Pokémon salvaje)
  curar: 368, // MUS_HEAL: la musiquita del Centro Pokémon
  objeto: 370, // MUS_OBTAIN_ITEM: recibir algo
  evolucion: 371, // MUS_EVOLVED: evolucionó
  interruptor: 44, // SE_UNLOCK: los de los gimnasios (servidor/acertijos.mjs)
  escalera: 40, // SE_ICE_STAIRS: sale la escalera de ARRECÍPOLIS
  grieta: 42, // SE_ICE_CRACK: el hielo se agrieta...
  roto: 43, // SE_FALL_WARP: ...y se rompe: caes
  giratoria: 46, // SE_ROTATING_GATE: una puerta giratoria
  empujon: 214, // SE_M_STRENGTH: una roca empujada con FUERZA
  plataforma: 32, // el de las plataformas de ENDRINO
  derrumbe: 20, // SE_BANG: se abre la pared de las ruinas de los REGI
  terremoto: 49, // SE_TRUCK_MOVE: tiembla la CÁMARA SELLADA
  // los de las BASES SECRETAS: los tapetes de nota (SE_NOTE_C...), los globos y la bola de lodo
  nota0: 62, nota1: 63, nota2: 64, nota3: 65, nota4: 66, nota5: 67, nota6: 68, nota7: 69,
  globoRojo: 74, globoAzul: 75, globoAmarillo: 76, lodo: 78,
};
// Efectos que pide el código del juego durante las animaciones (no vienen en los guiones, así que no salen
// de extraerAnimaciones): los botes de la Poké Ball al atrapar (SE_BALL_BOUNCE_1-4, SE_BALL_TRADE) y el de bajar
// una estadística (SE_M_STAT_DECREASE; el de subir, 239, sí sale). Se hallan con herramientas/probarAnimaciones.mjs.
// Al atrapar (B_ANIM_BALL_THROW, --especial 3 --ball=1 --caso=4) también: cada sacudida (SE_BALL), el clic
// (SE_RG_BALL_CLICK), la fanfarria (MUS_RG_CAUGHT_INTRO) y la música de después (MUS_CAUGHT, la pone el texto).
// Las fanfarrias de los hallazgos (servidor/hallazgos.mjs): un objeto (370), una MT (372) y una baya (387).
const SE_DEL_CODIGO = [56, 57, 58, 59, 60, 245, 23, 254, 531, 352, 410, 370, 372, 387];
// Música de combate (números de Esmeralda): una por clase de rival y su fanfarria al ganar
const MUSICA_COMBATE = {
  salvaje: 474, // MUS_VS_WILD
  entrenador: 476, // MUS_VS_TRAINER
  rival: 481, // MUS_VS_RIVAL
  malo: 475, // MUS_VS_AQUA_MAGMA: reclutas de la organización
  jefe: 483, // MUS_VS_AQUA_MAGMA_LEADER: administradores y el jefe
  gimnasio: 477, // MUS_VS_GYM_LEADER
  altoMando: 482, // MUS_VS_ELITE_FOUR
  campeon: 478, // MUS_VS_CHAMPION
  legendario: 470, // MUS_VS_RAYQUAZA
  victoria: 353, // MUS_VICTORY_WILD
  victoriaEntrenador: 412, // MUS_VICTORY_TRAINER
  victoriaMalo: 424, // MUS_VICTORY_AQUA_MAGMA
  victoriaGimnasio: 354, // MUS_VICTORY_GYM_LEADER
  victoriaLiga: 355, // MUS_VICTORY_LEAGUE
};
// Los que se sacan si no se piden otros: Ciudad Petalia, Villa Raíz y Pueblo Escaso con las rutas 101 a 104
const MAPAS = ['0.0', '0.9', '0.10', '0.16', '0.17', '0.18', '0.19'];
const MB_MOSTRADOR = 0x80; // MB_COUNTER: se habla con quien está detrás
const MB_CASCADA = 0x13; // MB_WATERFALL
const MB_SALTO = { 0x38: 4, 0x39: 3, 0x3A: 2, 0x3B: 1 }; // MB_JUMP_EAST, WEST, NORTH, SOUTH -> hacia dónde se salta
// Donde se surfea (TILE_FLAG_SURFABLE): estanque, mar, aguas profundas, cascada, corrientes, bajo los puentes...
const MB_AGUA = new Set([0x10, 0x11, 0x12, 0x13, 0x14, 0x15, 0x18, 0x19, 0x1A, 0x22, 0x2A, 0x50, 0x51, 0x52, 0x53, 0x6C, 0x6D, 0x70, 0x71, 0x72, 0x73]);
// La región de Mayab (historia/mundo.json) dice qué mapas de la ROM usa y qué sprites necesitan sus personajes;
// con eso, después de sacar los mapas se arman los de Mayab (herramientas/mayab.mjs).
const MUNDO = path.join(AQUI, '..', 'historia', 'mundo.json');
function leerMundo() {
  if (!fs.existsSync(MUNDO)) return null;
  try { return JSON.parse(fs.readFileSync(MUNDO, 'utf8')); } catch (e) { console.warn(`Aviso: no pude leer historia/mundo.json: ${e.message}`); return null; }
}
const ID_ROM = /^\d{1,3}\.\d{1,3}$/;
// los mapas pedidos (o los de siempre) más los que usa Mayab, sin repetir
function conMayab(base, mundo) {
  const extra = Array.isArray(mundo?.rom) ? mundo.rom.filter((id) => typeof id === 'string' && ID_ROM.test(id)) : [];
  return [...new Set([...base, ...extra])];
}
const MAX_MAPAS = 1500;
const SIN_MUSICA = 0x7FFF; // MUS_NONE (0x7FFF y 0xFFFF): el mapa no cambia la música
const TIPO_INTERIOR = 8; // MAP_TYPE_INDOOR

const idDe = (g, n) => `${g}.${n}`;
const dentroDe = (m, x, y) => x >= 0 && y >= 0 && x < m.ancho && y < m.alto;

// Los mapas pedidos y los interiores a los que se llega por sus warps (y por los de esos interiores: segundo piso,
// sótano...). Solo se siguen warps que el juego de verdad usa; no se agregan rutas ni ciudades que no se pidieron.
function conInteriores(rom, grupos, base) {
  const lista = [...base], vistos = new Set(base);
  for (let i = 0; i < lista.length && lista.length < MAX_MAPAS; i++) {
    const [g, n] = lista[i].split('.').map(Number);
    let m;
    try { m = leerMapa(rom, grupos, g, n); } catch { continue; }
    for (const w of leerWarps(rom, m)) {
      if (w.g === MAPA_DINAMICO || !dentroDe(m, w.x, w.y) || !usoWarp(comportamiento(rom, m, w.x, w.y)).tipo) continue;
      const id = idDe(w.g, w.num);
      if (vistos.has(id) || lista.length >= MAX_MAPAS) continue;
      let d;
      try { d = leerMapa(rom, grupos, w.g, w.num); } catch { continue; }
      if (d.tipo !== TIPO_INTERIOR) continue;
      vistos.add(id);
      lista.push(id);
    }
  }
  return lista;
}

// Warps del mapa, en el orden de la ROM (otros mapas llegan a "el warp N"):
// { x, y, e (elevación, 0 = cualquiera), a (mapa destino o '*' = de donde venías), w (warp de llegada),
//   tipo/dir (cómo se usa; sin tipo no lleva a ningún lado), mira/sale (cómo se llega aquí),
//   anim/tam/son (animación y sonido de la puerta) }.
// Las puertas animadas no se pisan: se entra empujando hacia ellas (van también en `puertas`).
// `crudos`: los warps de un mapa diseñado ({ x, y, e, a, w, de }); a puede llevar etiqueta ("2.2@pc-chenku").
function leerEventos(rom, m, disponibles, crudos = null) {
  const tabla = buscarTablaPuertas(rom);
  const anims = new Map(); // metatile -> { fila, p }
  const puertas = [];
  const warps = (crudos ?? leerWarps(rom, m)).map((w) => {
    const dentro = dentroDe(m, w.x, w.y);
    const mb = dentro ? comportamiento(rom, m, w.x, w.y) : -1;
    const a = w.a ?? (w.g === MAPA_DINAMICO ? '*' : idDe(w.g, w.num));
    const r = { x: w.x, y: w.y, e: w.e, a, w: w.w ?? w.warp };
    if (w.de) r.de = w.de; // qué puerta de la ROM reemplaza (herramientas/mayab.mjs)
    const uso = dentro ? usoWarp(mb) : { tipo: null };
    if (uso.tipo && (a === '*' || disponibles.has(a.split('@')[0]))) { r.tipo = uso.tipo; if (uso.dir) r.dir = uso.dir; }
    // si el destino no se sacó, se anota cómo se usaría (la región de Mayab puede reconectarlo a otro mapa)
    else if (uso.tipo) r.cerrado = uso.dir ? { tipo: uso.tipo, dir: uso.dir } : { tipo: uso.tipo };
    const ll = llegadaWarp(mb);
    if (ll.mira) r.mira = ll.mira;
    if (ll.sale) r.sale = true;
    if (mb === MB.PUERTA) {
      puertas.push([w.x, w.y]);
      const mt = bloqueEn(m, w.x, w.y) & 0x3FF, p = tabla.get(mt);
      r.son = p?.sonido === 1 ? 'puertaCorrediza' : 'puerta';
      if (p) {
        if (!anims.has(mt)) anims.set(mt, { fila: anims.size, p });
        r.anim = anims.get(mt).fila;
        r.tam = p.tam;
      }
    }
    return r;
  });
  return { warps, puertas, anims: [...anims.values()] };
}

// El suelo agrietado del PILAR CELESTE (ver CAMBIADOS en mapas.mjs): al pisarlo se cae al piso de abajo, a la misma
// casilla. Son warps de más, al final de los de la ROM: uno que lleva y, abajo, uno solo de llegada.
const MB_GRIETA = 0xD2;
function agregarCaidas(rom, grupos, m, warps) {
  const { agujeros, caen } = CAMBIADOS[idDe(m.g, m.n)] ?? {}, otro = agujeros ?? caen;
  if (!otro) return;
  const b = leerMapa(rom, grupos, ...otro.split('.').map(Number)), arriba = agujeros ? m : b, base = leerWarps(rom, b).length;
  let k = 0;
  for (let y = 0; y < arriba.alto; y++) for (let x = 0; x < arriba.ancho; x++) {
    if (comportamiento(rom, arriba, x, y) !== MB_GRIETA) continue;
    warps.push({ x, y, e: bloqueEn(m, x, y) >> 12, a: otro, w: base + k++, ...(agujeros ? { tipo: 'pisar' } : {}) });
  }
}

// Casilla de aparición: la pisable más cercana al centro.
function buscarInicio(datos) {
  const cx = datos.ancho / 2, cy = datos.alto / 2;
  let mejor = null;
  for (let y = 0; y < datos.alto; y++) for (let x = 0; x < datos.ancho; x++) {
    const e = datos.celdas[y * datos.ancho + x] & 15;
    if (!puedePisar(datos, x, y, e)) continue;
    const d = (x - cx) ** 2 + (y - cy) ** 2;
    if (!mejor || d < mejor.d) mejor = { x, y, d };
  }
  if (!mejor) throw new Error('el mapa no tiene casillas pisables');
  return [mejor.x, mejor.y];
}

// Datos de combate: especies, movimientos, habilidades, objetos, sprites e iconos
function extraerCombate(rom, { soloDatos = false } = {}) {
  const carpeta = path.join(DATOS, 'combate');
  if (!soloDatos) fs.rmSync(carpeta, { recursive: true, force: true });
  fs.mkdirSync(carpeta, { recursive: true });
  const movimientos = leerMovimientos(rom);
  const especies = leerEspecies(rom);
  marcarElegibles(especies);
  const { habilidades, objetos, zmax } = leerTablas(rom);
  const encuentros = leerEncuentros(rom);

  // Movimientos que puede aprender cada especie: por nivel, MT/tutor y los de sus preevoluciones
  const padre = new Map();
  especies.forEach((e, sp) => { for (const [, , destino] of e?.ev || []) if (!padre.has(destino)) padre.set(destino, sp); });
  const porNumero = new Map();
  especies.forEach((e, sp) => { if (e && !porNumero.has(e.num)) porNumero.set(e.num, sp); });
  const propios = (sp) => (especies[sp] ? [...especies[sp].a.map(([m]) => m), ...especies[sp].e] : []);
  const aprendizaje = especies.map((e, sp) => {
    if (!e) return null;
    const lista = new Set(propios(sp));
    if (!lista.size) propios(porNumero.get(e.num)).forEach((m) => lista.add(m)); // formas sin lista propia
    for (let p = padre.get(sp), n = 0; p !== undefined && n < 4; p = padre.get(p), n++) propios(p).forEach((m) => lista.add(m));
    lista.delete(0);
    return [...lista].sort((a, b) => a - b);
  });
  const compactas = especies.map((e, sp) => e && {
    n: e.n, num: e.num, t: e.t, b: e.b, h: e.h, p: e.p, f: e.f, co: e.co, c: e.c, x: e.x, sel: e.sel, y: e.y, cr: e.cr, g: e.g, ...(e.hu[1] ? { hu: e.hu } : {}),
    evo: e.ev.length ? 1 : 0, ev: e.ev.map(([metodo, param, destino]) => [metodo, param, destino]), fc: e.fc,
    nv: e.a.filter(([, nivel]) => nivel <= 100).map(([m, nivel]) => [m, nivel]),
  });
  // se escribe aparte y luego se reemplaza, por si el servidor está leyendo
  const escribir = (nombre, datos) => {
    const destino = path.join(carpeta, nombre);
    fs.writeFileSync(`${destino}.tmp`, JSON.stringify(datos));
    fs.renameSync(`${destino}.tmp`, destino);
  };
  escribir('especies.json', compactas);
  escribir('aprendizaje.json', aprendizaje);
  escribir('movimientos.json', movimientos);
  escribir('habilidades.json', habilidades);
  escribir('objetos.json', objetos);
  const info = extraerInfoObjetos(rom, objetos, movimientos); // precios, bolsillos, descripciones y el movimiento de cada MT
  if (info) escribir('objetos-info.json', info);
  else console.warn('  objetos: no cuadró su tabla; la mochila irá sin precios ni descripciones');
  escribir('zmax.json', zmax);
  const iconos = extraerIconosObjetos(rom, path.join(DATOS, 'interfaz', 'objetos.png'));
  if (iconos) console.log(`  iconos de objetos: ${iconos.n} (tabla en 0x${iconos.tabla.toString(16)})`);
  else console.warn('  iconos de objetos: no encontré su tabla; la mochila y los botones irán sin dibujos');
  const letrasWeb = escribirFuentesWeb(rom, path.join(DATOS, 'interfaz')); // las letras del juego para los menús de la página
  if (!letrasWeb) console.warn('  letras: no encontré las fuentes del juego; los menús usarán las del sistema');
  if (soloDatos) {
    console.log(`  combate: ${especies.filter(Boolean).length} especies, ${movimientos.length} movimientos, ${objetos.length} objetos`);
    return { encuentros, especies: especies.filter(Boolean).length, iconos };
  }
  const sprites = extraerSprites(rom, especies, path.join(DATOS, 'pokemon'), path.join(carpeta, 'iconos.png'));
  escribirShiny(rom, especies); // los mismos con sus colores shiny
  console.log(`  combate: ${especies.filter(Boolean).length} especies (${especies.filter((e) => e?.sel).length} elegibles),`
    + ` ${movimientos.length} movimientos, ${habilidades.length} habilidades, ${objetos.length} objetos,`
    + ` ${sprites.n} sprites${sprites.fallos ? ` (${sprites.fallos} fallaron)` : ''}, ${Object.keys(encuentros).length} tablas de encuentros`);
  return { encuentros, especies: especies.filter(Boolean).length, iconos };
}

// a un temporal y luego se reemplaza: el servidor nunca entrega un archivo a medio escribir
function escribirArchivo(nombre, datosArchivo) {
  const destino = path.join(DATOS, 'mapas', nombre);
  fs.writeFileSync(`${destino}.tmp`, datosArchivo);
  fs.renameSync(`${destino}.tmp`, destino);
}
// dibujos (capa de abajo y de arriba, con los mapas conectados alrededor), puertas abriéndose y el JSON
function escribirMapa(rom, m, id, datos, vecinos, anims) {
  const { abajo, arriba } = dibujarMapa(rom, m, MARGEN, vecinos);
  escribirArchivo(`${id}-abajo.png`, abajo.png());
  escribirArchivo(`${id}-arriba.png`, arriba.png());
  // puertas abriéndose: una fila de 32 px por cada modelo de puerta del mapa, con sus 3 cuadros
  if (anims.length) {
    const hoja = new Imagen(Math.max(...anims.map(({ p }) => 16 * p.tam * CUADROS_PUERTA)), 32 * anims.length);
    for (const { fila, p } of anims) hoja.encima(dibujarPuerta(rom, m, p), 0, fila * 32);
    escribirArchivo(`${id}-puertas.png`, hoja.png());
  }
  escribirArchivo(`${id}.json`, JSON.stringify(datos));
  // el agua, las flores... que se mueven (herramientas/animMapas.mjs) y la lista de los mapas que las tienen
  escribirAnimMapa(path.join(DATOS, 'mapas'), rom, m, id, MARGEN, vecinos);
  escribirIndiceAnimados(path.join(DATOS, 'mapas'));
}

// Casillas del mapa: hierba alta (MB_TALL_GRASS), mostradores, cascadas (MB_WATERFALL: se suben con CASCADA),
// bordillos que se saltan hacia un lado (MB_JUMP_*: { dir: [casillas] }, dir como en reglas.js) y
// (colisión << 4) | elevación de cada una (bloque del juego: metatile en los bits 0-9, colisión en 10-11, elevación
// en 12-15). El agua donde se surfea es la de elevación 1, menos las `secos`: elevación 1 sin colisión que no es agua
// (el piso del gimnasio de Azuliza, un muelle), que se pisan como suelo.
function casillas(rom, m) {
  const hierba = [], mostradores = [], cascadas = [], celdas = [], saltos = {}, secos = [];
  for (let y = 0; y < m.alto; y++) for (let x = 0; x < m.ancho; x++) {
    const mb = comportamiento(rom, m, x, y);
    if (mb === 2) hierba.push(y * m.ancho + x);
    else if (mb === MB_MOSTRADOR) mostradores.push(y * m.ancho + x);
    else if (mb === MB_CASCADA) cascadas.push(y * m.ancho + x);
    else if (MB_SALTO[mb]) (saltos[MB_SALTO[mb]] ??= []).push(y * m.ancho + x);
    const b = bloqueEn(m, x, y);
    celdas.push((((b >> 10) & 3) << 4) | (b >> 12));
    if (!((b >> 10) & 3) && (b >> 12) === 1 && !MB_AGUA.has(mb)) secos.push(y * m.ancho + x);
  }
  return { hierba, mostradores, cascadas, saltos, celdas, secos };
}

// Para pintar un diseño en el editor (herramientas/editor, /isla): <id>-piezas.png (cada pieza que se puede usar,
// dibujada completa, de COLUMNAS_PALETA en fila) y <id>-piezas.json { columnas, paleta: [[metatile, bloque, agua]] en el
// orden de la hoja, bloques (los del mapa como quedó), diseno (sin lo pintado), ancho, alto, aplicado (lo pintado
// que ya lleva) }.
const COLUMNAS_PALETA = 16;
function escribirPaleta(rom, h) {
  const { m } = h;
  const filas = Math.max(1, Math.ceil(h.paleta.length / COLUMNAS_PALETA));
  const bloques = new Uint16Array(COLUMNAS_PALETA * filas).fill(h.paleta[0]?.[0] ?? 0);
  h.paleta.forEach(([id], k) => { bloques[k] = id; });
  const hoja = dibujarMapa(rom, { ...m, ancho: COLUMNAS_PALETA, alto: filas, bloques, pavimentos: undefined, repintar: undefined }, 0);
  hoja.abajo.encima(hoja.arriba);
  escribirArchivo(`${h.id}-piezas.png`, hoja.abajo.png());
  escribirArchivo(`${h.id}-piezas.json`, JSON.stringify({
    // agua: 1 si es de las que se surfean (a la altura del agua); las otras de esa altura se pisan (un muelle)
    columnas: COLUMNAS_PALETA, paleta: h.paleta.map(([id, b]) => [id, b, MB_AGUA.has(metatile(rom, m, id).atributo & 0xFF) ? 1 : 0]), ancho: m.ancho, alto: m.alto, bloques: [...m.bloques], diseno: h.diseno, aplicado: h.pintado,
  }));
}

// Un mapa nuevo de Mayab (herramientas/disenos/), en el mismo formato que los de la ROM
const DIRS_TODAS = [1, 2, 3, 4];
function extraerDiseno(rom, h, disponibles, npcs) {
  const { m } = h;
  const { warps, puertas, anims } = leerEventos(rom, m, disponibles, h.warps);
  const { hierba, mostradores, celdas } = casillas(rom, m);
  const lista = [];
  h.npcs.forEach((n, k) => {
    const s = npcs.hoja.sprite(n.g);
    if (s < 0) { console.warn(`  Aviso: ${h.clave}: el sprite ${n.g} no se puede dibujar`); return; }
    const npc = { i: 100 + k, x: n.x, y: n.y, e: celdas[n.y * m.ancho + n.x] & 15, s, mov: n.mov, dir: n.dir, textos: n.textos };
    // marcas para el servidor (la enfermera que cura, la recepción del coliseo...): solo claves conocidas
    if (n.extra?.enfermera === true) npc.enfermera = true;
    if (typeof n.extra?.coliseo === 'string' && /^[a-z]{1,16}$/.test(n.extra.coliseo)) npc.coliseo = n.extra.coliseo;
    if (n.mov !== 'quieto') npc.dirs = DIRS_TODAS;
    if (n.mov === 'pasear') { npc.rx = n.rx; npc.ry = n.ry; }
    if (n.entrenador) { // entrenador del camino (ver lienzo.entrenador): el servidor lo hace retarte
      Object.assign(npc, { entrenador: true, ruta: `${h.clave}-${k}`, nombre: n.entrenador.nombre, vista: n.entrenador.vista, cuantos: n.entrenador.n, vencido: n.entrenador.vencido });
    }
    lista.push(npc);
  });
  const datos = prepararMapa({
    id: h.id, nombre: h.nombre, ...(h.region ? { region: h.region } : {}), ancho: m.ancho, alto: m.alto, margen: MARGEN, interior: h.interior, correr: !h.interior, mostrarNombre: !h.interior,
    celdas, puertas, warps, musica: h.musica, hierba, mostradores,
    conexiones: h.conexiones.map(({ dir, offset, a, ancho, alto }) => ({ dir, offset, a, ancho, alto })),
    // los Pokémon de la hierba los pone herramientas/mayab.mjs (zonasSalvajes de historia/mayab.json)
    encuentros: hierba.length ? { tasa: 20, ranuras: [] } : null,
    npcs: lista, carteles: h.carteles, lugar: h.lugar, diseno: h.clave, ...(h.adornos ? { adornos: true } : {}),
  });
  datos.inicio = buscarInicio(datos);
  delete datos.puertasSet;
  delete datos.hierbaSet;
  delete datos.mostradoresSet;
  escribirMapa(rom, m, h.id, datos, h.conexiones.map((c) => ({ dir: c.dir, offset: c.offset, mapa: c.m })), anims);
  if (h.paleta) escribirPaleta(rom, h);
  // las salidas por el borde: que se puedan pisar
  for (const c of h.conexiones) {
    for (let k = c.desde; k < c.desde + c.anchoSalida; k++) {
      const [x, y] = c.dir <= 2 ? [k, c.dir === 1 ? m.alto - 1 : 0] : [c.dir === 3 ? 0 : m.ancho - 1, k];
      if (celdas[y * m.ancho + x] >> 4) console.warn(`  Aviso: ${h.clave}: la salida a ${c.clave} está tapada en (${x},${y})`);
    }
  }
  const avisos = h.faltan.length ? `; metatiles que no están en ningún mapa: ${h.faltan.map((i) => i.toString(16)).join(' ')}` : '';
  console.log(`  diseño ${h.id}: ${h.nombre} (${m.ancho}x${m.alto}, ${warps.filter((w) => w.tipo).length} puertas, `
    + `junto a ${h.conexiones.map((c) => c.clave).join(', ') || 'nada'}${hierba.length ? `, ${hierba.length} casillas de hierba` : ''}`
    + `${lista.length ? `, ${lista.length} NPCs` : ''}${h.carteles.length ? `, ${h.carteles.length} carteles` : ''}${avisos})`);
  return { musica: h.musica, indice: { nombre: h.nombre, ancho: m.ancho, alto: m.alto, ...(h.region ? { region: h.region } : {}) } };
}

// Un mapa: datos (colisión, elevación, puertas, warps, hierba, encuentros, NPCs, carteles, mapas vecinos) y sus dos
// capas dibujadas con lo que lo rodea. encuentros: las tablas de la ROM (cada mapa con la suya). disponibles: los
// mapas que se sacan (un warp o un borde hacia otro mapa no lleva a ningún lado). npcs: { hoja, banderas }.
// lugares: { secciones (leerSecciones), region (id -> kanto/johto/hoenn) }.
let tablasSalvajes = null;
function extraerMapa(rom, grupos, lugares, id, encuentros, disponibles, npcs) {
  const [g, n] = id.split('.').map(Number);
  const m = leerMapa(rom, grupos, g, n);
  const nombreDe = (mm) => { const l = nombreLugar(lugares.secciones, mm); return l ? nombreBonito(l) : null; };
  // de una región no se pasa a otra (el tren magnético de Azafrán lleva a Trigal): esa puerta queda cerrada
  const propia = lugares.region.get(id);
  const abiertos = { has: (a) => disponibles.has(a) && (!propia || !lugares.region.has(a) || lugares.region.get(a) === propia) };
  const { warps, puertas, anims } = leerEventos(rom, m, abiertos);
  agregarCaidas(rom, grupos, m, warps);
  // casillas de hierba alta (MB_TALL_GRASS), mostradores (para hablar con quien está detrás) y celdas
  const { hierba, mostradores, cascadas, saltos, celdas, secos } = casillas(rom, m);
  // alrededor, los mapas conectados (las rutas vecinas) como en el juego; a los que se sacan se puede pasar
  const vecinos = leerConexiones(rom, grupos, m);
  const conexiones = vecinos.map((v) => ({ dir: v.dir, offset: v.offset, a: idDe(v.mapa.g, v.mapa.n), ancho: v.mapa.ancho, alto: v.mapa.alto }))
    .filter((c) => abiertos.has(c.a));
  const datos = prepararMapa({
    id, nombre: nombreDe(m) ?? `Mapa ${id}`, region: lugares.region.get(id), ancho: m.ancho, alto: m.alto, margen: MARGEN,
    interior: m.tipo === TIPO_INTERIOR, ...banderasMapa(rom, grupos, g, n),
    celdas, puertas, warps, musica: m.musica, hierba, mostradores, ...(cascadas.length ? { cascadas } : {}),
    ...(Object.keys(saltos).length ? { saltos } : {}), ...(secos.length ? { secos } : {}), conexiones,
    encuentros: hierba.length ? encuentros[id] ?? null : null,
    npcs: leerNpcs(rom, m, npcs.banderas, npcs.hoja),
    carteles: leerCarteles(rom, m, npcs.banderas),
  });
  if (REGIONES_DETALLES.includes(datos.region)) detallarMapa(rom, m, datos, (tablasSalvajes ??= leerTablasSalvajes(rom))[id], { banderas: npcs.banderas, pokemon: (npcs.pokemon ??= graficosPokemon()), grupos, hay: abiertos.has });
  if (REGIONES_ACERTIJOS.includes(datos.region)) acertijar(rom, grupos, m, datos, path.join(DATOS, 'mapas'), (g) => npcs.hoja.sprite(g)); // interruptores, hielo, puertas giratorias...
  datos.inicio = buscarInicio(datos);
  delete datos.puertasSet;
  for (const k of ['hierbaSet', 'salvajesSet', 'cascadasSet', 'secosSet', 'saltosMap', 'biciMap', 'empujeMap']) delete datos[k];
  escribirMapa(rom, m, id, datos, vecinos, anims);
  const lados = ['', 'sur', 'norte', 'oeste', 'este'];
  const usables = warps.filter((w) => w.tipo).length;
  console.log(`  mapa ${id}: ${datos.nombre}${datos.interior ? ' (interior)' : ''} (${m.ancho}x${m.alto}, ${usables} salidas`
    + `${anims.length ? `, ${anims.length} puertas animadas` : ''}, música ${m.musica}`
    + `${vecinos.length ? `, junto a ${vecinos.map((v) => `${nombreDe(v.mapa) ?? `${v.mapa.g}.${v.mapa.n}`} (${lados[v.dir]})`).join(', ')}` : ''}`
    + `${hierba.length ? `, ${hierba.length} casillas de hierba${datos.encuentros ? '' : ' sin Pokémon'}` : ''}`
    + `${datos.npcs.length ? `, ${datos.npcs.length} NPCs` : ''}${datos.carteles.length ? `, ${datos.carteles.length} carteles` : ''})`);
  return { musica: m.musica, indice: { nombre: datos.nombre, ancho: m.ancho, alto: m.alto, region: datos.region } };
}

// Canciones y efectos: cada una a datos/audio/canciones/<id>.json y todas las muestras juntas en muestras.bin.
// Se leen en el orden dado y el banco solo agrega muestras al final, así que si `ids` empieza con las de antes,
// esas quedan iguales (una página abierta con el muestras.bin viejo sigue sonando bien).
function escribirAudio(rom, ids) {
  const tabla = buscarTablaCanciones(rom);
  const modo = buscarModoSonido(rom);
  const banco = new Banco();
  const hechas = [];
  const carpeta = path.join(DATOS, 'audio', 'canciones');
  fs.mkdirSync(carpeta, { recursive: true });
  for (const id of ids) {
    try {
      const c = leerCancion(rom, tabla, id, banco, modo);
      const destino = path.join(carpeta, `${id}.json`);
      fs.writeFileSync(`${destino}.tmp`, JSON.stringify(c));
      fs.renameSync(`${destino}.tmp`, destino);
      hechas.push(id);
    } catch (e) {
      console.warn(`  Aviso: no pude leer la canción ${id}: ${e.message}`);
    }
  }
  const muestras = path.join(DATOS, 'audio', 'muestras.bin');
  fs.writeFileSync(`${muestras}.tmp`, banco.binario());
  fs.renameSync(`${muestras}.tmp`, muestras);
  console.log(`  audio: ${hechas.length} canciones y efectos, ${banco.lista.length} muestras`
    + ` (${(banco.largo / 1024).toFixed(0)} KB), tabla en 0x${(0x08000000 + tabla.o).toString(16)},`
    + ` mezclador ${modo.hz} Hz con ${modo.canales} voces`);
  return hechas;
}

// Gritos de los Pokémon: datos/audio/gritos/<especie>.pcm (PCM de 8 bits con signo) y datos/audio/gritos.json
// ({ hz: { especie: frecuencia }, de: [especie -> la especie cuyo grito usa, 0 = ninguno],
//    faltan: [[número nacional, nombre, [especies]]] los que la ROM no trae }). El navegador los pide cuando hacen falta.
// Los que falten se bajan de internet con herramientas/gritosRed.mjs; si ya se bajaron, aquí se juntan.
function escribirGritos(rom) {
  const carpeta = path.join(DATOS, 'audio', 'gritos');
  fs.rmSync(carpeta, { recursive: true, force: true });
  fs.mkdirSync(carpeta, { recursive: true });
  let r;
  const especies = leerEspecies(rom);
  try { r = extraerGritos(rom, especies); } catch (e) { console.warn(`  Aviso: no pude sacar los gritos: ${e.message}`); return; }
  const hz = {};
  let bytes = 0;
  for (const [sp, g] of r.gritos) {
    fs.writeFileSync(path.join(carpeta, `${sp}.pcm`), g.pcm);
    hz[sp] = Math.round(g.hz);
    bytes += g.pcm.length;
  }
  const destino = path.join(DATOS, 'audio', 'gritos.json');
  const faltan = [...r.faltan].map(([num, base]) => [num, especies[base].n, [base, ...especies.flatMap((e, sp) => (sp !== base && e?.num === num && !r.de[sp] ? [sp] : []))]]);
  fs.writeFileSync(`${destino}.tmp`, JSON.stringify({ hz, de: r.de, faltan }));
  fs.renameSync(`${destino}.tmp`, destino);
  console.log(`  gritos: ${r.gritos.size} (${(bytes / 1048576).toFixed(1)} MB), ${r.de.filter(Boolean).length} especies con grito; tabla en 0x${r.tabla.toString(16)}`);
  const red = juntarGritosRed(path.join(DATOS, 'audio'));
  const quedan = JSON.parse(fs.readFileSync(destino, 'utf8')).faltan.length;
  if (red) console.log(`  + ${red} gritos bajados de internet (datos/audio/gritos-red/)`);
  if (quedan) console.log(`  La ROM no trae ${quedan} gritos: bájalos con  node herramientas/gritosRed.mjs`);
}

// Sprites de los NPCs de todos los mapas: datos/npcs.png (una fila por sprite) y su lista para indice.json
function escribirNpcs(hoja) {
  fs.writeFileSync(path.join(DATOS, 'mudanza.png'), mudanza(hoja.rom).png());
  const { img, sprites } = hoja.dibujar();
  const destino = path.join(DATOS, 'npcs.png');
  fs.writeFileSync(`${destino}.tmp`, img.png());
  fs.renameSync(`${destino}.tmp`, destino);
  console.log(`  NPCs: ${sprites.length} sprites distintos (hoja ${img.w}x${img.h})`);
  return sprites;
}

// Todos los mapas de la lista, con sus NPCs (como al empezar una partida nueva) y los encuentros de la ROM.
// extra (los de las regiones que no venían en la lista) va al final: así los sprites de NPCs que ya estaban
// conservan su fila en npcs.png y un servidor que sigue andando con los mapas de antes los sigue dibujando bien.
// previos: los graphicsId de la hoja de antes (indice.npcs), en orden: van primero, así ninguna fila se mueve (las
// historias y los mapas que ya están la usan) y lo nuevo queda al final.
function extraerMapas(rom, grupos, lugares, lista, sprites = [], disenos = [], extra = [], previos = [], islas = []) {
  const disponibles = new Set([...lista, ...extra, ...disenos.map((h) => h.id), ...islas.map((h) => h.id)]);
  const encuentros = leerEncuentros(rom);
  const npcs = { hoja: new HojaNpcs(rom), banderas: banderasIniciales(rom) };
  for (const g of previos) if (Number.isInteger(g)) npcs.hoja.sprite(g);
  const mapas = {}, musicas = new Set();
  for (const id of lista) {
    const r = extraerMapa(rom, grupos, lugares, id, encuentros, disponibles, npcs);
    mapas[id] = r.indice;
    musicas.add(r.musica);
  }
  for (const h of disenos) {
    const r = extraerDiseno(rom, h, disponibles, npcs);
    mapas[h.id] = r.indice;
    musicas.add(r.musica);
  }
  for (const g of sprites) if (Number.isInteger(g)) npcs.hoja.sprite(g); // los de los personajes de la historia
  for (const id of extra) {
    const r = extraerMapa(rom, grupos, lugares, id, encuentros, disponibles, npcs);
    mapas[id] = r.indice;
    musicas.add(r.musica);
  }
  // los de los personajes de las historias de Kanto, Johto y Hoenn (actores con g), al final como los pone
  // herramientas/spritesHistoria.mjs
  for (const g of graficosHistorias()) npcs.hoja.sprite(g);
  // las islas (la Isla Coliseo) al final: si traen un sprite nuevo, queda después de todos los de antes
  for (const h of islas) {
    const r = extraerDiseno(rom, h, disponibles, npcs);
    mapas[h.id] = r.indice;
    musicas.add(r.musica);
  }
  return { mapas, musicas, npcs: escribirNpcs(npcs.hoja) };
}

// Las islas fuera de las regiones (herramientas/disenos/: ISLAS, grupo 91)
function hacerIslas(rom, grupos) {
  const { hechos, avisos } = armarDisenos({ rom, grupos }, ISLAS, GRUPO_ISLAS);
  for (const a of avisos) console.warn(`  Aviso (islas): ${a}`);
  return hechos;
}

// --solo-coliseo: solo las islas (la Isla Coliseo): sus mapas y su lugar en indice.json. La hoja de NPCs queda
// igual (las filas de antes, en su orden; un sprite nuevo iría al final). Se puede correr con el servidor andando.
function soloIslas(rom) {
  const grupos = buscarGrupos(rom);
  const rutaIndice = path.join(DATOS, 'indice.json');
  const indice = JSON.parse(fs.readFileSync(rutaIndice, 'utf8'));
  const islas = hacerIslas(rom, grupos);
  const npcs = { hoja: new HojaNpcs(rom), banderas: banderasIniciales(rom) };
  const previos = Array.isArray(indice.npcs) ? indice.npcs.map((q) => q?.g) : [];
  for (const g of previos) if (Number.isInteger(g)) npcs.hoja.sprite(g);
  const antes = npcs.hoja.lista.length;
  if (antes !== previos.length || previos.some((g, k) => npcs.hoja.usados.get(g) !== k)) {
    console.error('La hoja de NPCs no sale igual que la de antes: corre el extractor con --solo-mapas (saca también las islas).');
    process.exit(1);
  }
  const disponibles = new Set([...Object.keys(indice.mapas ?? {}), ...islas.map((h) => h.id)]);
  for (const h of islas) {
    const r = extraerDiseno(rom, h, disponibles, npcs);
    indice.mapas[h.id] = r.indice;
    const canciones = indice.audio?.canciones ?? [];
    if (!canciones.includes(r.musica)) console.warn(`  Aviso: la música ${r.musica} de ${h.nombre} no está extraída (corre --solo-mapas para sacarla).`);
  }
  if (npcs.hoja.lista.length > antes) indice.npcs = escribirNpcs(npcs.hoja); // un sprite nuevo: al final de la hoja
  fs.writeFileSync(`${rutaIndice}.tmp`, JSON.stringify(indice, null, 1));
  fs.renameSync(`${rutaIndice}.tmp`, rutaIndice);
  console.log(`Listo (solo islas): ${islas.map((h) => `${h.id} ${h.nombre}`).join(', ')}`);
}

// Marcos de ventana del juego (para los menús y carteles de la página): datos/interfaz/marcos.png
function escribirMarcos(rom, indice) {
  const m = extraerMarcos(rom);
  if (!m) { console.warn('  marcos: no encontré la tabla de marcos de ventana; la página usará los suyos'); delete indice.interfaz; return; }
  fs.mkdirSync(path.join(DATOS, 'interfaz'), { recursive: true });
  fs.writeFileSync(path.join(DATOS, 'interfaz', 'marcos.png'), m.img.png());
  for (let k = 0; k < NUM_MARCOS; k++) for (const e of [2, 3]) fs.writeFileSync(path.join(DATOS, 'interfaz', `marco-x${e}-${k}.png`), marcoAmpliado(m.img, k, e).png());
  indice.interfaz = { marcos: NUM_MARCOS };
  console.log(`  marcos de ventana: ${NUM_MARCOS} (tabla en 0x${m.tabla.toString(16)})`);
}

// Mapa de la región de Mayab con las piezas del mapa del PokéNav: datos/interfaz/region.png, region-cursor.png y
// region.json (dónde está cada lugar). Si la ROM no lo tiene donde se espera, el menú usa el dibujo de la página.
function escribirRegion(rom, indice) {
  const r = extraerRegion(rom);
  indice.region = Boolean(r);
  if (!r) return;
  const carpeta = path.join(DATOS, 'interfaz');
  fs.mkdirSync(carpeta, { recursive: true });
  escribirAtlas(rom, carpeta);
  for (const [nombre, datosArchivo] of [['region.png', r.mapa.png()], ['region-cursor.png', r.cursor.png()], ['region.json', JSON.stringify(r.info)]]) {
    const destino = path.join(carpeta, nombre);
    fs.writeFileSync(`${destino}.tmp`, datosArchivo);
    fs.renameSync(`${destino}.tmp`, destino);
  }
  console.log(`  mapa de la región: ${r.info.pueblos.length} pueblos, ${Object.keys(r.info.casillas).length} lugares`);
}

// La pantalla para elegir inicial de Quetzal: datos/interfaz/iniciales.png (el fondo), iniciales-sprites.png y
// iniciales.json (las listas de iniciales por región y por tipo). Necesita datos/combate/especies.json.
function escribirIniciales(rom, indice) {
  let especies = null;
  try { especies = JSON.parse(fs.readFileSync(path.join(DATOS, 'combate', 'especies.json'), 'utf8')); } catch { /* sin combate */ }
  const r = especies ? extraerIniciales(rom, especies) : null;
  indice.iniciales = Boolean(r);
  if (!r) { console.log('  pantalla de iniciales: no está donde se esperaba (queda el menú de texto)'); return; }
  const carpeta = path.join(DATOS, 'interfaz');
  fs.mkdirSync(carpeta, { recursive: true });
  for (const [nombre, datosArchivo] of [['iniciales.png', r.fondo.png()], ['iniciales-sprites.png', r.sprites.png()], ['iniciales.json', JSON.stringify(r.info)]]) {
    const destino = path.join(carpeta, nombre);
    fs.writeFileSync(`${destino}.tmp`, datosArchivo);
    fs.renameSync(`${destino}.tmp`, destino);
  }
  console.log(`  pantalla de iniciales: ${r.info.grupos.length} grupos de tres`);
}

// El POKéMON de SURF (herramientas/surf.mjs): datos/interfaz/surf.png
function escribirSurf(rom, indice) {
  console.log(escribirBici(rom, indice, DATOS) ? '  bici: sprite listo' : '  bici: el sprite no está donde se esperaba');
  const img = extraerSurf(rom);
  indice.surf = Boolean(img);
  if (!img) { console.log('  surf: el sprite no está donde se esperaba (se surfea sin él)'); return; }
  const carpeta = path.join(DATOS, 'interfaz');
  fs.mkdirSync(carpeta, { recursive: true });
  const destino = path.join(carpeta, 'surf.png');
  fs.writeFileSync(`${destino}.tmp`, img.png());
  fs.renameSync(`${destino}.tmp`, destino);
  console.log('  surf: sprite listo');
  const efectos = escribirEfectosCampo(rom, carpeta); // la hierba que se mueve al pisarla, el polvo, las huellas...
  console.log(efectos.length ? `  efectos del campo: ${efectos.join(', ')}` : '  efectos del campo: no los encontré');
}

// --solo-mo: el sprite de SURF, las cascadas, los bordillos, el suelo seco y los obstáculos de las MO de los mapas de Kanto, Johto y Hoenn que ya están en datos/mapas
// (solo se les agrega ese dato; nada más cambia). Se puede correr con el servidor andando.
function soloMo(rom) {
  const grupos = buscarGrupos(rom);
  const rutaIndice = path.join(DATOS, 'indice.json');
  const indice = JSON.parse(fs.readFileSync(rutaIndice, 'utf8'));
  escribirSurf(rom, indice);
  let mapas = 0, conCascadas = 0, conSaltos = 0, conSecos = 0, obstaculos = 0;
  for (const f of fs.readdirSync(path.join(DATOS, 'mapas'))) {
    const r = /^(\d{1,3})\.(\d{1,3})\.json$/.exec(f);
    if (!r) continue;
    const archivo = path.join(DATOS, 'mapas', f);
    const datos = JSON.parse(fs.readFileSync(archivo, 'utf8'));
    if (!['kanto', 'johto', 'hoenn'].includes(datos.region)) continue; // los de Mayab se arman de diseños
    const m = leerMapa(rom, grupos, Number(r[1]), Number(r[2]));
    if (m.ancho !== datos.ancho || m.alto !== datos.alto) { console.warn(`  Aviso: el mapa ${datos.id} no coincide con la ROM; no se toca`); continue; }
    const { cascadas, saltos, secos } = casillas(rom, m);
    mapas++;
    const antes = JSON.stringify(datos);
    if (cascadas.length) { datos.cascadas = cascadas; conCascadas++; } else delete datos.cascadas;
    if (Object.keys(saltos).length) { datos.saltos = saltos; conSaltos++; } else delete datos.saltos;
    if (secos.length) { datos.secos = secos; conSecos++; } else delete datos.secos;
    for (const n of datos.npcs ?? []) { // los obstáculos de las MO (como los marca leerNpcs)
      const mo = n && OBSTACULOS[indice.npcs?.[n.s]?.g];
      if (mo) { n.mo = mo; n.mov = 'quieto'; n.dir = 1; delete n.dirs; obstaculos++; }
    }
    if (JSON.stringify(datos) === antes) continue;
    fs.writeFileSync(`${archivo}.tmp`, JSON.stringify(datos));
    fs.renameSync(`${archivo}.tmp`, archivo);
  }
  fs.writeFileSync(`${rutaIndice}.tmp`, JSON.stringify(indice, null, 1));
  fs.renameSync(`${rutaIndice}.tmp`, rutaIndice);
  console.log(`Listo (solo MO): ${mapas} mapas revisados, ${conCascadas} con cascadas, ${conSaltos} con bordillos, ${conSecos} con suelo de elevación 1 que no es agua, ${obstaculos} obstáculos de MO`);
}

// --solo-cambiados: los mapas de CAMBIADOS (mapas.mjs) y los conectados con ellos (en su orilla se ve el cambiado). Sus
// personajes quedan como estaban: apuntan a la hoja de NPCs, que no se toca.
function soloCambiados(rom) {
  const grupos = buscarGrupos(rom), { lugares } = armarRegiones(rom, grupos);
  const indice = JSON.parse(fs.readFileSync(path.join(DATOS, 'indice.json'), 'utf8')), disponibles = new Set(Object.keys(indice.mapas));
  const encuentros = leerEncuentros(rom), npcs = { hoja: new HojaNpcs(rom), banderas: banderasIniciales(rom) };
  const ids = new Set(Object.keys(CAMBIADOS));
  for (const id of [...ids]) for (const v of leerConexiones(rom, grupos, leerMapa(rom, grupos, ...id.split('.').map(Number)))) ids.add(idDe(v.mapa.g, v.mapa.n));
  const lista = [...ids].filter((id) => disponibles.has(id));
  for (const id of lista) {
    const archivo = path.join(DATOS, 'mapas', `${id}.json`), antes = JSON.parse(fs.readFileSync(archivo, 'utf8'));
    extraerMapa(rom, grupos, lugares, id, encuentros, disponibles, npcs);
    const datos = JSON.parse(fs.readFileSync(archivo, 'utf8'));
    datos.npcs = antes.npcs;
    escribirArchivo(`${id}.json`, JSON.stringify(datos));
  }
  console.log(`Listo (solo cambiados): ${lista.join(', ')}`);
}

// --solo-nuevos: los mapas de las regiones que todavía no están en datos/ (al agrandar REGIONES, en regiones.mjs). Los de
// antes quedan igual, salvo las puertas que llevaban a los nuevos, que se abren. Después: herramientas/ponerAlDia.mjs.
function soloNuevos(rom) {
  const grupos = buscarGrupos(rom), { lugares, regiones } = armarRegiones(rom, grupos);
  const rutaIndice = path.join(DATOS, 'indice.json'), indice = JSON.parse(fs.readFileSync(rutaIndice, 'utf8'));
  const nuevos = deRegiones(Object.keys(indice.mapas).filter((id) => indice.mapas[id].region || !lugares.region.has(id)), regiones); // (o que estaban sin región)
  const disponibles = new Set([...Object.keys(indice.mapas), ...nuevos]), encuentros = leerEncuentros(rom);
  const npcs = { hoja: new HojaNpcs(rom), banderas: banderasIniciales(rom) }, musicas = new Set();
  for (const q of indice.npcs ?? []) if (Number.isInteger(q?.g)) npcs.hoja.sprite(q.g); // los de antes, en su fila
  for (const id of nuevos) { const r = extraerMapa(rom, grupos, lugares, id, encuentros, disponibles, npcs); indice.mapas[id] = r.indice; musicas.add(r.musica); }
  const son = new Set(nuevos);
  let puertas = 0;
  for (const id of Object.keys(indice.mapas)) {
    if (son.has(id) || !ID_ROM.test(id)) continue;
    const archivo = path.join(DATOS, 'mapas', `${id}.json`), datos = JSON.parse(fs.readFileSync(archivo, 'utf8'));
    const abre = (datos.warps ?? []).filter((w) => w?.cerrado && son.has(w.a) && datos.region === lugares.region.get(w.a));
    if (!abre.length) continue;
    for (const w of abre) { Object.assign(w, w.cerrado); delete w.cerrado; puertas++; }
    escribirArchivo(`${id}.json`, JSON.stringify(datos));
  }
  indice.npcs = escribirNpcs(npcs.hoja);
  const antes = indice.audio?.canciones ?? [], mas = [...new Set([...musicas, ...Object.values(EFECTOS)])].filter((c) => !antes.includes(c) && c < SIN_MUSICA).sort((x, y) => x - y);
  if (mas.length) indice.audio.canciones = escribirAudio(rom, [...antes, ...mas]);
  if (indice.audio) indice.audio.efectos = EFECTOS;
  indice.regiones = resumenRegiones(regiones);
  fs.writeFileSync(`${rutaIndice}.tmp`, JSON.stringify(indice, null, 1));
  fs.renameSync(`${rutaIndice}.tmp`, rutaIndice);
  console.log(`Listo (solo nuevos): ${nuevos.length} mapas (${nuevos.join(', ') || 'no falta ninguno'}), ${puertas} puertas abiertas, ${mas.length} canciones`);
}

// --solo-mapas: vuelve a sacar los mapas (los pedidos, o los de la vez pasada, con sus interiores), los personajes y
// la música que les falte, sin tocar el combate: así se puede correr con el servidor andando.
function soloMapas(rom, pedidos) {
  const grupos = buscarGrupos(rom);
  const { lugares, regiones } = armarRegiones(rom, grupos);
  const rutaIndice = path.join(DATOS, 'indice.json');
  const indice = JSON.parse(fs.readFileSync(rutaIndice, 'utf8'));
  const mundo = leerMundo();
  const base = conMayab(pedidos.length ? pedidos : (Array.isArray(indice.base) ? indice.base : MAPAS), mundo);
  const disenos = mundo ? hacerDisenos(rom, grupos) : [];
  const lista = conInteriores(rom, grupos, conDisenos(base, disenos));
  const extra = deRegiones(lista, regiones);
  const previos = Array.isArray(indice.npcs) ? indice.npcs.map((s) => s?.g) : [];
  const { mapas, musicas, npcs } = extraerMapas(rom, grupos, lugares, lista, mundo?.sprites, disenos, extra, previos, hacerIslas(rom, grupos));
  // personajes: el mismo atlas, y en el índice sus paletas (para el personaje personalizable)
  const { atlas, personajes } = extraerPersonajes(rom);
  const rutaAtlas = path.join(DATOS, 'personajes.png');
  fs.writeFileSync(`${rutaAtlas}.tmp`, atlas.png());
  fs.renameSync(`${rutaAtlas}.tmp`, rutaAtlas);
  indice.personajes = personajes;
  escribirMarcos(rom, indice);
  escribirRegion(rom, indice);
  escribirIniciales(rom, indice);
  escribirSurf(rom, indice);
  // las canciones de antes primero (mismo orden), luego las nuevas
  const antes = Array.isArray(indice.audio?.canciones) ? indice.audio.canciones : [];
  const nuevas = [...new Set([...Object.values(EFECTOS), ...Object.values(MUSICA_COMBATE), ...SE_DEL_CODIGO, ...musicas])]
    .filter((c) => !antes.includes(c) && c < SIN_MUSICA).sort((x, y) => x - y);
  indice.audio = { ...indice.audio, efectos: EFECTOS, combate: MUSICA_COMBATE, canciones: escribirAudio(rom, [...antes, ...nuevas]) };
  Object.assign(indice, { margen: MARGEN, base, mapas, npcs, regiones: resumenRegiones(regiones), mapasMayab: paraMayab(lista, disenos) });
  fs.writeFileSync(`${rutaIndice}.tmp`, JSON.stringify(indice, null, 1));
  fs.renameSync(`${rutaIndice}.tmp`, rutaIndice);
  agregarPersonajes(DATOS);
  console.log(`Listo: ${lista.length + extra.length} mapas (${extra.length} de Kanto, Johto y Hoenn), ${nuevas.length} canciones nuevas`);
  if (mundo) armarMayab();
  armarHabitat();
  armarHallazgos(rom);
}

// Los POKéMON shiny: sus sprites de combate con la paleta shiny (datos/pokemon-shiny). especies: las de la ROM
// (o, con --solo-shiny, las de datos/combate/especies.json)
function escribirShiny(rom, especies) {
  const r = extraerSpritesShiny(rom, especies, path.join(DATOS, 'pokemon-shiny'));
  const iconos = extraerIconosShiny(rom, especies, path.join(DATOS, 'combate', 'iconos-shiny.png'));
  console.log(`  shiny: ${r.n} sprites${r.fallos ? ` (${r.fallos} fallaron)` : ''} y ${iconos} iconos`);
}

// Qué especie es cada gráfico de POKéMON de los mapas (las especies ya se sacaron con el combate)
function graficosPokemon() {
  try { return especiesPorGrafico(JSON.parse(fs.readFileSync(path.join(DATOS, 'combate', 'especies.json'), 'utf8'))); } catch { return new Map(); }
}

// Los POKéMON chiquitos que te siguen (datos/seguidores), con las especies de datos/combate/especies.json
function escribirSeguidores(rom) {
  const especies = JSON.parse(fs.readFileSync(path.join(DATOS, 'combate', 'especies.json'), 'utf8'));
  const r = extraerSeguidores(rom, especies, path.join(DATOS, 'seguidores'));
  if (!r) { console.warn('Aviso: no encontré los seguidores donde se esperan; no habrá Pokémon que te sigan.'); return; }
  agregarPersonajes(DATOS); // los personajes POKéMON salen de ellos
  console.log(`Seguidores: ${r.hechos} sprites (${r.shiny} con versión shiny) para ${r.especies} especies${r.fallos.length ? ` (no salieron: ${r.fallos.join(', ')})` : ''}.`);
}

function main() {
  const argumentos = process.argv.slice(2);
  const [rutaRom, ...pedidos] = argumentos.filter((a) => !['--solo-mapas', '--solo-combate', '--solo-gritos', '--solo-mo', '--solo-audio', '--solo-seguidores', '--solo-shiny', '--solo-coliseo', '--solo-cambiados', '--solo-nuevos'].includes(a));
  if (!rutaRom) {
    console.error('Uso: node herramientas/extraer.mjs "C:\\ruta\\a\\PokemonQuetzal.gba" [0.0 0.9 ...]');
    process.exit(1);
  }
  const rom = new Rom(fs.readFileSync(rutaRom));
  const titulo = rom.b.subarray(0xA0, 0xAC).toString('latin1').replace(/\0+$/, '');
  console.log(`ROM: "${titulo}" (${(rom.n / 1048576).toFixed(0)} MB)`);
  if (titulo !== 'PKM QUETZAL') console.warn('Aviso: no parece Pokémon Quetzal; sigo de todos modos.');
  if (argumentos.includes('--solo-mapas')) { soloMapas(rom, pedidos); return; }
  if (argumentos.includes('--solo-mo')) { soloMo(rom); return; }
  if (argumentos.includes('--solo-cambiados')) { soloCambiados(rom); return; }
  if (argumentos.includes('--solo-nuevos')) { soloNuevos(rom); return; }
  if (argumentos.includes('--solo-coliseo')) { soloIslas(rom); return; }
  if (argumentos.includes('--solo-seguidores')) { escribirSeguidores(rom); console.log('Listo (solo seguidores).'); return; }
  if (argumentos.includes('--solo-shiny')) { // los shiny: sprites de combate y de los que te siguen
    escribirShiny(rom, JSON.parse(fs.readFileSync(path.join(DATOS, 'combate', 'especies.json'), 'utf8')));
    escribirSeguidores(rom);
    console.log('Listo (solo shiny).');
    return;
  }
  if (argumentos.includes('--solo-gritos')) { escribirGritos(rom); console.log('Listo (solo gritos).'); return; }
  if (argumentos.includes('--solo-audio')) { // las mismas canciones, en el mismo orden (muestras.bin queda igual)
    const rutaIndice = path.join(DATOS, 'indice.json');
    const indice = JSON.parse(fs.readFileSync(rutaIndice, 'utf8'));
    const antes = Array.isArray(indice.audio?.canciones) ? indice.audio.canciones : [];
    if (!antes.length) { console.error('No hay canciones en datos/indice.json: corre el extractor completo.'); process.exit(1); }
    let escenas = []; // lo que suena en las cinemáticas (herramientas/cinematicas.mjs)
    try { escenas = JSON.parse(fs.readFileSync(path.join(DATOS, 'cinematicas.json'), 'utf8')).sonidos ?? []; } catch { /* sin cinemáticas */ }
    const ids = [...new Set([...antes, ...SE_DEL_CODIGO, ...Object.values(EFECTOS), ...escenas])]; // las nuevas al final
    const hechas = escribirAudio(rom, ids);
    if (hechas.length !== ids.length) console.warn(`Aviso: salieron ${hechas.length} de ${ids.length} canciones.`);
    indice.audio.efectos = EFECTOS;
    indice.audio.canciones = hechas;
    fs.writeFileSync(`${rutaIndice}.tmp`, JSON.stringify(indice, null, 1));
    fs.renameSync(`${rutaIndice}.tmp`, rutaIndice);
    console.log('Listo (solo audio).');
    return;
  }
  if (argumentos.includes('--solo-combate')) {
    const r = extraerCombate(rom, { soloDatos: true });
    extraerInterfaz(rom, path.join(DATOS, 'combate', 'interfaz')); // (vacía su carpeta: las otras tres van siempre detrás)
    extraerEspaldas(rom, path.join(DATOS, 'combate', 'interfaz'));
    extraerRivales(rom, path.join(DATOS, 'combate', 'interfaz'));
    agregarArte(path.join(DATOS, 'combate', 'interfaz'));
    const rutaIndice = path.join(DATOS, 'indice.json');
    if (fs.existsSync(rutaIndice)) {
      const indice = JSON.parse(fs.readFileSync(rutaIndice, 'utf8'));
      indice.objetos = r.iconos ? { porFila: r.iconos.porFila, tam: r.iconos.tam } : undefined;
      fs.writeFileSync(`${rutaIndice}.tmp`, JSON.stringify(indice, null, 1));
      fs.renameSync(`${rutaIndice}.tmp`, rutaIndice);
    }
    console.log('Listo (solo combate).');
    return;
  }

  const grupos = buscarGrupos(rom);
  console.log(`Tabla de mapas en 0x${grupos.gMapGroups.toString(16)}: ${grupos.tablas.length} grupos,`
    + ` ${grupos.tamanos.reduce((a, b) => a + b, 0)} mapas.`);
  const { lugares, regiones } = armarRegiones(rom, grupos);

  // la carpeta vieja de sprites sueltos se reemplazó por un atlas (personajes.png)
  fs.rmSync(path.join(DATOS, 'personajes'), { recursive: true, force: true });
  fs.mkdirSync(path.join(DATOS, 'mapas'), { recursive: true });
  fs.rmSync(path.join(DATOS, 'audio'), { recursive: true, force: true });
  fs.mkdirSync(path.join(DATOS, 'audio', 'canciones'), { recursive: true });

  const combate = extraerCombate(rom);
  escribirSeguidores(rom); // los POKéMON que te siguen al caminar
  const mundo = leerMundo();
  const base = conMayab(pedidos.length ? pedidos : MAPAS, mundo);
  const indice = {
    margen: MARGEN, base, mapas: {}, personajes: [], combate: { especies: combate.especies },
    objetos: combate.iconos ? { porFila: combate.iconos.porFila, tam: combate.iconos.tam } : undefined,
    audio: { efectos: EFECTOS, combate: MUSICA_COMBATE, canciones: [] },
  };
  const canciones = new Set([...Object.values(EFECTOS), ...Object.values(MUSICA_COMBATE), ...SE_DEL_CODIGO]);
  // pantalla de combate y animaciones de los movimientos (con sus sonidos)
  const interfaz = extraerInterfaz(rom, path.join(DATOS, 'combate', 'interfaz'));
  extraerEspaldas(rom, path.join(DATOS, 'combate', 'interfaz')); // tu personaje de espaldas lanzando la Poké Ball
  extraerRivales(rom, path.join(DATOS, 'combate', 'interfaz')); // los entrenadores rivales de frente
  agregarArte(path.join(DATOS, 'combate', 'interfaz')); // y el dibujo grande de Potter (arte/), de espaldas y de frente
  const anims = extraerAnimaciones(rom, path.join(DATOS, 'combate', 'anim'));
  for (const id of anims?.sonidos || []) canciones.add(id);
  indice.combate.interfaz = Boolean(interfaz);
  indice.combate.anims = Boolean(anims);

  const disenos = mundo ? hacerDisenos(rom, grupos) : [];
  const lista = conInteriores(rom, grupos, conDisenos(base, disenos));
  const hechos = extraerMapas(rom, grupos, lugares, lista, mundo?.sprites, disenos, deRegiones(lista, regiones), [], hacerIslas(rom, grupos));
  for (const c of hechos.musicas) if (c < SIN_MUSICA) canciones.add(c);
  indice.mapas = hechos.mapas;
  indice.regiones = resumenRegiones(regiones);
  indice.mapasMayab = paraMayab(lista, disenos);
  indice.npcs = hechos.npcs;

  const { atlas, personajes } = extraerPersonajes(rom);
  fs.writeFileSync(path.join(DATOS, 'personajes.png'), atlas.png());
  indice.personajes = personajes;
  console.log(`  personajes: ${personajes.length} (atlas ${atlas.w}x${atlas.h})`);
  escribirMarcos(rom, indice);
  escribirRegion(rom, indice);
  escribirIniciales(rom, indice);
  escribirSurf(rom, indice);

  indice.audio.canciones = escribirAudio(rom, [...canciones].sort((a, b) => a - b));
  escribirGritos(rom);

  fs.writeFileSync(path.join(DATOS, 'indice.json'), JSON.stringify(indice, null, 1));
  agregarPersonajes(DATOS);
  console.log(`Listo: ${DATOS}`);
  if (mundo) armarMayab();
  armarHabitat();
  armarHallazgos(rom);
}

// Kanto, Johto y Hoenn completas (herramientas/regiones.mjs): los nombres de sus lugares y qué mapas son de cada una
function armarRegiones(rom, grupos) {
  const secciones = leerSecciones(rom);
  if (!secciones.principal) console.warn('  Aviso: no encontré la tabla de nombres de lugares; los mapas irán sin nombre');
  const regiones = catalogoRegiones(rom, grupos, secciones);
  const region = new Map();
  for (const [clave, r] of Object.entries(regiones)) {
    for (const id of r.mapas) region.set(id, clave);
    console.log(`  región ${r.nombre}: ${r.mapas.length} mapas, se empieza en ${r.inicio}`);
  }
  return { lugares: { secciones, region }, regiones };
}
// los mapas de las regiones que no están en la lista
const deRegiones = (lista, regiones) => {
  const ya = new Set(lista);
  return [...new Set(Object.values(regiones).flatMap((r) => r.mapas))].filter((id) => !ya.has(id));
};
// los mapas de la ROM (y los diseños) con los que se arma Mayab: los de siempre, no los que se sacaron para las regiones
const paraMayab = (lista, disenos) => [...lista, ...disenos.map((h) => h.id)];
// lo que va en indice.json: { kanto: { nombre, inicio, mapas: n } } (cada mapa dice su región en su JSON)
const resumenRegiones = (regiones) => Object.fromEntries(Object.entries(regiones)
  .map(([clave, r]) => [clave, { nombre: r.nombre, inicio: r.inicio, mapas: r.mapas.length }]));

// Los mapas nuevos de Mayab (herramientas/disenos/), armados con los metatiles de la ROM
function hacerDisenos(rom, grupos) {
  const { hechos, avisos } = armarDisenos({ rom, grupos });
  for (const a of avisos) console.warn(`  Aviso (diseños): ${a}`);
  return hechos;
}
// también se sacan los interiores a los que llevan sus puertas (y los de esos: pisos de arriba...)
function conDisenos(base, disenos) {
  const extra = disenos.flatMap((h) => h.warps.map((w) => String(w.a).split('@')[0]))
    .filter((id) => ID_ROM.test(id) && !disenos.some((h) => h.id === id));
  return [...new Set([...base, ...extra])];
}

// Los mapas de Mayab salen de los que se acaban de sacar (y se escriben en datos/, nunca en publico/)
// Las Poké Balls del suelo, lo escondido, los árboles de bayas y lo que regala la gente (herramientas/hallazgos.mjs)
function armarHallazgos(rom) {
  const datos = cargarDatos(path.join(DATOS, 'combate'));
  const r = hallarMapas(rom, DATOS, { primeraBaya: datos.idObj('Cheri Berry'), nombre: nombrar(datos) });
  console.log(`  hallazgos: ${r.bolas} Poké Balls, ${r.ocultos} escondidos, ${r.arboles} árboles de bayas y ${r.regalos} regalos`);
}

// Dónde sale cada Pokémon (la Pokédex), con las tablas de todos los mapas ya escritos
function armarHabitat() {
  try {
    const r = escribirHabitat(DATOS);
    console.log(`  habitat.json: ${r.especies} especies salvajes en ${r.lugares} lugares`);
  } catch (e) { console.warn(`Aviso: no pude armar datos/habitat.json: ${e.message}`); }
}

function armarMayab() {
  try {
    const r = generarMayab({ datos: DATOS, historia: path.join(AQUI, '..', 'historia') });
    console.log(`  Mayab: ${r.mapas} mapas (${r.lugares} lugares, ${r.actores} personajes de la historia); se empieza en ${r.inicio}`);
  } catch (e) { console.warn(`Aviso: no pude armar los mapas de Mayab: ${e.message}`); }
}

main();
