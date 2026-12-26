// Arma datos/anim/rom.bin: solo los bytes de la ROM de Quetzal que usan las animaciones de combate
// (guiones, plantillas, gráficos, paletas, fondos, Pokémon, terrenos, iconos de objetos).
// La ROM se lee en su lugar (QUETZAL_ROM o la ruta de siempre) y nunca se copia entera.
//
//   node herramientas/romDispersa.mjs           arma datos/anim/rom.bin
//   node herramientas/romDispersa.mjs --probar  además corre todo con la imagen dispersa y compara con la ROM completa
import fs from 'node:fs';
import { crearEscena, correr, COMBATE, COMBATE_DOBLE as DOBLES } from './probarAnimaciones.mjs';
import { QUETZAL } from '../publico/gba/pegamento.js';
import { descomprimir } from '../publico/gba/descomprimir.js';
import { armarRom, expandirRom, TAM_ROM } from '../publico/gba/romDispersa.js';
import simbolosRom from '../datos/anim/simbolos-rom.json' with { type: 'json' };

const SALIDA = new URL('../datos/anim/rom.bin', import.meta.url);
const N_TERRENOS = 10;
const N_TIPOS = 19; // Normal..Hada con la numeración de Quetzal (incluye ???)
// las animaciones que usan el azar del juego (Random) se corren también con estas semillas: cada rama puede leer otros datos
const SEMILLAS = Array.from({ length: 12 }, (_, i) => 0x9E3779B9 * (i + 1) >>> 0);

const esPtr = (v) => v >= 0x8000000 && v < 0x8000000 + TAM_ROM;

// Animaciones que no son de movimientos (tablas general, de estado y especial), lanzadas como lo hace combate.js:
// sobre el mismo Pokémon (cambios de características, estados, megaevolución...) de cada lado, con todos los
// animArg de los cambios de características y Drenadoras de un lado al otro.
const ARGS_ETAPAS = [...[13, 20, 35, 42].flatMap((base) => [1, 2, 3, 4, 5, 6, 7].map((s) => base + s)), 55, 56, 57, 58];
const ANIM_ETAPAS = 0, ANIM_DRENADORAS = 13;
// B_ANIM_BALL_THROW: tu Poké Ball contra el rival con cada una de las 28 (enum PokeBall, con ganchos.idBall que la
// devuelve tal cual) y cada final (0-3 sacudidas y se escapa, 4 atrapado): cada una lee su dibujo y sus partículas
export const ANIM_LANZAR_BALL = 3, N_BALLS = 28, CASOS_BALL = 5;
const conBalls = (esc) => { esc.ganchos.idBall = (x) => x; return esc; };
export function corridasExtra() {
  const lista = [];
  for (let objeto = 0; objeto < N_BALLS; objeto++) {
    for (let caso = 0; caso < CASOS_BALL; caso++) lista.push({ id: ANIM_LANZAR_BALL, op: { tabla: 'especial', atacante: 0, objetivo: 1, bola: { objeto, caso } } });
  }
  for (const [tabla, n] of [['general', QUETZAL.nAnimGenerales], ['estado', QUETZAL.nAnimEstados], ['especial', QUETZAL.nAnimEspeciales]]) {
    for (let id = 0; id < n; id++) {
      const args = tabla !== 'general' ? [0] : id === ANIM_ETAPAS ? ARGS_ETAPAS : id === ANIM_DRENADORAS ? [0x001, 0x100] : [0];
      for (const b of [0, 1]) for (const arg of args) lista.push({ id, op: { tabla, atacante: b, objetivo: b, arg } });
    }
  }
  return lista;
}

function trazar() {
  const traza = new Uint8Array(TAM_ROM);
  const esc = conBalls(crearEscena({}, { traza }));
  const n = esc.n;
  const marcar = (a, largo) => { if (esPtr(a)) traza.fill(1, a & 0x1FFFFFF, (a & 0x1FFFFFF) + largo); };
  const intentar = (a) => { if (!esPtr(a)) return; try { descomprimir(n, a); } catch { /* no es un dato comprimido */ } };
  const t0 = Date.now();

  // 1) todas las animaciones de movimientos: cada lado, los dos turnos y en combate doble
  let errores = 0, conAzar = 0;
  for (let mov = 1; mov < QUETZAL.nAnimMovimientos; mov++) {
    let tipos = false;
    for (const op of [{}, { atacante: 1, objetivo: 0 }, { turno: 1 }, { combate: DOBLES, objetivo: 3 }, { combate: DOBLES, atacante: 2, objetivo: 1 }]) {
      const r = correr(esc, mov, op);
      if (r.error) errores++;
      tipos ||= r.dependeDelTipo;
      if (r.usaAzar) { conAzar++; for (const semilla of SEMILLAS) correr(esc, mov, { ...op, semilla }); }
    }
    // guiones con jumpifmovetypeequal: cada tipo puede llevar a otra rama
    if (tipos) for (let tipo = 0; tipo < N_TIPOS; tipo++) for (const op of [{}, { atacante: 1, objetivo: 0 }]) correr(esc, mov, { ...op, tipo });
  }
  // las generales, de estado y especiales
  let erroresExtra = 0;
  for (const { id, op } of corridasExtra()) {
    const r = correr(esc, id, op);
    if (r.error) erroresExtra++;
    if (r.usaAzar) { conAzar++; for (const semilla of SEMILLAS) correr(esc, id, { ...op, semilla }); }
  }
  console.log(`${conAzar} corridas usan el azar del juego (repetidas con ${SEMILLAS.length} semillas)`);
  console.log(`animaciones: ${((Date.now() - t0) / 1000).toFixed(1)} s (${errores} corridas con error, se esperan las de movimientos Z/Dinamax; ${erroresExtra} de las otras tablas, se esperan las de Pokécubo y lanzamiento con entrenador)`);

  // 2) cada terreno de combate
  for (let t = 0; t < N_TERRENOS; t++) esc.preparar({ ...COMBATE, terreno: t });

  // 3) gráficos de animación por etiqueta: { ptr, u16 tamaño, u16 etiqueta } y { ptr, u16 etiqueta, u16 }; fondos { imagen, paleta, mapa }
  const pics = Number.parseInt(simbolosRom.gBattleAnimPicTable, 16), pals = Number.parseInt(simbolosRom.gBattleAnimPaletteTable, 16);
  const fondos = Number.parseInt(simbolosRom.gBattleAnimBackgroundTable, 16);
  for (let a = pics; a < pals; a += 8) { marcar(a, 8); intentar(n.$r32(a)); }
  for (let a = pals; a < fondos; a += 8) { marcar(a, 8); intentar(n.$r32(a)); }
  for (let a = fondos; esPtr(n.$r32(a)) && esPtr(n.$r32(a + 4)) && esPtr(n.$r32(a + 8)); a += 12) {
    for (let k = 0; k < 12; k += 4) intentar(n.$r32(a + k));
  }
  for (const [nombre, h] of Object.entries(simbolosRom)) if (/^g/.test(nombre)) intentar(Number.parseInt(h, 16));

  // 4) todos los Pokémon: frente, espalda, paletas normal y variocolor, más sus tablas
  for (let sp = 0; sp < QUETZAL.nEspecies; sp++) {
    for (const tabla of [QUETZAL.frentes, QUETZAL.espaldas, QUETZAL.paletas, QUETZAL.paletasShiny]) { marcar(tabla + sp * 8, 8); intentar(n.$r32(tabla + sp * 8)); }
    marcar(QUETZAL.coordsFrente + sp * 4, 4); marcar(QUETZAL.coordsEspalda + sp * 4, 4);
    marcar(QUETZAL.elevacion + sp, 1); marcar(QUETZAL.especies + sp * 36, 36);
  }
  marcar(QUETZAL.movimientos, QUETZAL.nMovimientos * 24);
  marcar(QUETZAL.animMovimientos, QUETZAL.nAnimMovimientos * 4);

  // 5) iconos de objetos
  for (let i = 0; i < QUETZAL.nObjetos; i++) { marcar(QUETZAL.iconosObjetos + i * 8, 8); intentar(n.$r32(QUETZAL.iconosObjetos + i * 8)); intentar(n.$r32(QUETZAL.iconosObjetos + i * 8 + 4)); }
  return traza;
}

function probar() {
  // misma corrida con la ROM completa y con la dispersa: cuadros, sonidos y la última pantalla deben coincidir
  const completa = conBalls(crearEscena());
  process.env.QUETZAL_ROM_DISPERSA = '1';
  const dispersa = conBalls(crearEscena());
  delete process.env.QUETZAL_ROM_DISPERSA;
  const huella = (esc) => { let h = 0; for (const v of esc.pantalla) h = (Math.imul(h, 31) + v) | 0; return h; };
  let distintos = 0;
  const corridas = [];
  for (let mov = 1; mov < QUETZAL.nAnimMovimientos; mov++) for (const op of [{}, { atacante: 1, objetivo: 0 }]) corridas.push({ id: mov, op });
  corridas.push(...corridasExtra());
  for (const { id: mov, op } of corridas) {
    const ha = [], hb = [];
    const a = correr(completa, mov, { ...op, dibujarCada: 8, alCuadro: (k) => { if (k % 8 === 0) ha.push(huella(completa)); } });
    const b = correr(dispersa, mov, { ...op, dibujarCada: 8, alCuadro: (k) => { if (k % 8 === 0) hb.push(huella(dispersa)); } });
    if (a.cuadros !== b.cuadros || a.error !== b.error || a.se.join() !== b.se.join() || ha.join() !== hb.join()) {
      distintos++;
      if (distintos <= 10) console.log(`distinto: mov ${mov} ${JSON.stringify(op)}: ${a.cuadros}/${b.cuadros} cuadros, ${a.error ?? 'ok'} / ${b.error ?? 'ok'}`);
    }
    // con azar: otra semilla cualquiera de las de la traza
    if (a.usaAzar && !op.semilla) corridas.push({ id: mov, op: { ...op, semilla: SEMILLAS[mov % SEMILLAS.length] } });
  }
  console.log(distintos ? `${distintos} corridas distintas` : 'la imagen dispersa da lo mismo que la ROM completa');
  return distintos;
}

if (process.argv[1]?.endsWith('romDispersa.mjs')) {
  const ruta = process.env.QUETZAL_ROM || 'PokemonQuetzalSpanishAlpha9v1.gba';
  const rom = new Uint8Array(fs.readFileSync(ruta));
  const traza = trazar();
  const { bin, tramos, bytes } = armarRom(rom, traza);
  // a un temporal y luego se reemplaza: el servidor nunca entrega un rom.bin a medio escribir
  const temporal = new URL('../datos/anim/rom.bin.tmp', import.meta.url);
  fs.writeFileSync(temporal, bin);
  try { fs.renameSync(temporal, SALIDA); } catch { fs.writeFileSync(SALIDA, bin); fs.rmSync(temporal, { force: true }); }
  console.log(`rom.bin: ${tramos} tramos, ${(bytes / 1024 / 1024).toFixed(2)} MB de ${(rom.length / 1024 / 1024).toFixed(0)} MB`);
  expandirRom(bin); // que se pueda leer
  if (process.argv.includes('--probar')) process.exitCode = probar() ? 1 : 0;
}
