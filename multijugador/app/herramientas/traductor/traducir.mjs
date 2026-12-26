// Traduce a JavaScript las animaciones de combate del código de pokeemerald-expansion (y la parte del motor
// que usan: sprites, tareas, paletas, fondos...). El resultado corre sobre la memoria de publico/gba/.
//
//   node herramientas/traductor/traducir.mjs <carpeta de la fuente> <mapa.json> <salida.js>
//
// mapa.json sale de mapear.mjs: dice en qué dirección de la ROM de Quetzal quedó cada plantilla, rutina
// y tarea, para que lo que lee la ROM y lo que hace el código traducido sean lo mismo.
import fs from 'node:fs';
import path from 'node:path';
import { Preprocesador } from './preprocesador.mjs';
import { Analizador } from './sintaxis.mjs';
import { Generador } from './generador.mjs';

// Archivos cuyo código se traduce (además de todos los battle_anim*.c)
export const MOTOR = ['sprite.c', 'task.c', 'palette.c', 'trig.c', 'util.c', 'scanline_effect.c', 'math_util.c', 'bg.c', 'gpu_regs.c',
  'battle_intro.c', 'dma3_manager.c', 'malloc.c', 'random.c', 'battle_interface.c', 'battle_bg.c', 'window.c', 'item_icon.c', 'pokeball.c'];

// Archivos de los que solo se toman datos (tablas de animaciones afines, OAM...); sus funciones van a mano
export const SOLO_DATOS = ['pokemon.c', 'data.c'];

// Funciones que existen en esos archivos pero se escriben a mano: tocan cosas que la app maneja por su cuenta,
// o leen tablas de especies y movimientos, que en Quetzal tienen el formato viejo de Esmeralda
export const A_MANO = ['UpdateHealthboxAttribute', 'LoadBattleTextboxAndBackground', 'DrawMainBattleBackground', 'LoadBattleMenuWindowGfx',
  'UpdateOamPriorityInAllHealthboxes', 'SetHealthboxSpriteInvisible', 'SetHealthboxSpriteVisible',
  'GetItemIconPic', 'GetItemIconPalette', // la tabla de iconos de Quetzal es la vieja (gItemIconTable), no gItemsInfo
  'Random32', // en random.c está en ensamblador (NAKED): traducido quedaba vacío y Random() daba siempre 0
];

// Estructuras cuyo acomodo necesita el código escrito a mano
export const ESTRUCTURAS = ['Sprite', 'SpriteTemplate', 'OamData', 'BattleSpriteData', 'BattleSpriteInfo', 'BattleHealthboxInfo', 'BattleBarInfo',
  'BattleAnimationInfo', 'MonSpritesGfx', 'BattlePokemon', 'Task', 'Main', 'BattleStruct', 'Pokemon', 'SpriteFrameImage', 'CompressedSpriteSheet',
  'SpritePalette', 'SpriteSheet', 'BgTemplate', 'ScanlineEffect', 'PaletteFadeControl', 'DisableStruct', 'BattleAnimBackground', 'Coords16',
  'SubspriteTable', 'Subsprite', 'BattleAnimBgData', 'MoveInfo', 'SpeciesInfo'];

export function acomodos(unidades) {
  const r = {};
  for (const n of ESTRUCTURAS) {
    for (const u of unidades) {
      const s = u.an.structs.get(`struct ${n}`) ?? u.an.structs.get(`union ${n}`);
      if (!s) continue;
      try {
        const d = u.an.disposicion({ k: 'struct', n, union: Boolean(s.union) });
        const campos = {};
        for (const c of d.campos) if (c.n) campos[c.n] = c.bits != null ? [c.off, u.an.tamano(c.tipo), c.bit, c.bits] : [c.off, u.an.tamano(c.tipo)];
        r[n] = { tam: d.tam, campos };
      } catch { /* tipo incompleto */ }
      break;
    }
  }
  return r;
}

// Lo que llama el entorno directamente
export const ENTRADAS = ['gAffineAnims_BattleSpritePlayerSide', 'gAffineAnims_BattleSpriteOpponentSide', 'gReservedSpritePaletteCount',
  'gMultiuseSpriteTemplate', 'gBattleEnvironment', 'GetBattlerSpriteDefault_Y', 'GetSubstituteSpriteDefault_Y', 'InitPrioritiesForVisibleBattlers', 'LoadSpriteSheet',
  'FreeSpriteTilesByTag', 'FreeSpritePaletteByTag', 'IndexOfSpritePaletteTag', 'GetSpriteTileStartByTag', 'Alloc_', 'AllocZeroed_', 'Free', 'RunTasks', 'ResetTasks', 'AnimateSprites', 'BuildOamBuffer', 'ResetSpriteData', 'LoadOam', 'ProcessSpriteCopyRequests',
  'FreeAllSpritePalettes', 'CreateSprite', 'DestroySprite', 'LoadSpritePalette', 'AllocSpritePalette', 'StartSpriteAnim', 'CalcCenterToCornerVec',
  'ResetPaletteFade', 'UpdatePaletteFade', 'TransferPlttBuffer', 'BeginNormalPaletteFade', 'CopyBufferedValuesToGpuRegs', 'InitGpuRegManager',
  'SetGpuReg', 'GetGpuReg', 'ProcessDma3Requests', 'ClearDma3Requests', 'ScanlineEffect_Clear', 'ScanlineEffect_InitHBlankDmaTransfer', 'ScanlineEffect_Stop',
  'InitHeap', 'ResetBgsAndClearDma3BusyFlags', 'InitBgsFromTemplates', 'SetBgAttribute', 'ShowBg', 'HideBg', 'ClearBattleAnimationVars',
  'ClearBattleAnimBg', 'MoveBattlerSpriteToBG', 'ResetBattleAnimBg', 'SeedRng', 'Random', 'IsBattlerSpritePresent', 'GetBattlerSpriteCoord',
  'GetBattlerSpriteSubpriority', 'GetBattlerSpriteBGPriority', 'InitBattleAnimBg', 'DestroyAnimSprite', 'CopyToBgTilemapBuffer',
  'CopyBgTilemapBufferToVram', 'LoadBgTiles', 'FillBgTilemapBufferRect', 'SetBgTilemapBuffer', 'UnsetBgTilemapBuffer', 'InitBattleBgsVideo',
  'gBattleAnimBgCntSet', 'gBattleAnimBgCntGet', 'gBattleBgTemplates', 'gBattleAnimArgs', 'gAnimScriptCallback', 'gAnimScriptActive',
  'gAnimFramesToWait', 'gAnimVisualTaskCount', 'gAnimSoundTaskCount', 'gAnimSpriteIndexArray', 'gBattleAnimAttacker', 'gBattleAnimTarget',
  'gAnimMoveIndex', 'gAnimMovePower', 'gAnimMoveDmg', 'gAnimFriendship', 'gAnimMoveTurn', 'gAnimDisableStructPtr', 'gAnimBattlerSpecies',
  'gAnimCustomPanning', 'gBattle_BG0_X', 'gBattle_BG0_Y', 'gBattle_BG1_X', 'gBattle_BG1_Y', 'gBattle_BG2_X', 'gBattle_BG2_Y', 'gBattle_BG3_X',
  'gBattle_BG3_Y', 'gBattle_WIN0H', 'gBattle_WIN0V', 'gBattle_WIN1H', 'gBattle_WIN1V', 'gSprites', 'gTasks', 'gPlttBufferUnfaded', 'gPlttBufferFaded',
  'gPaletteFade', 'gScanlineEffect', 'gScanlineEffectRegBuffers', 'gOamMatrices', 'gMain', 'gBattlerSpriteIds', 'gBattlerPositions',
  'gBattlersCount', 'gBattleTypeFlags', 'gBattleSpritesDataPtr', 'gBattleMons', 'gBattlerPartyIndexes', 'gBattleTerrain', 'gBattleWeather',
  'gBattleAnimBattlerSpriteIds', 'gReservedSpritePaletteCount', 'gDecompressionBuffer', 'gHeap', 'sBattleAnimScriptPtr', 'gBattleStruct',
  'RunAnimScriptCommand', 'gMonSpritesGfxPtr', 'gBattleMoveDamage', 'gCurrentMove', 'gIntroSlideFlags', 'gBattlerAttacker', 'gBattlerTarget',
  'gPlayerParty', 'gEnemyParty', 'gAbsentBattlerFlags', 'gHitMarker', 'gWeatherMoveAnim', 'gFieldStatuses', 'gDisableStructs'];

const FIJAS = ['MODERN 1', 'NDEBUG 1', 'TESTING 0', '__STDC_VERSION__ 201710L', 'offsetof(t, m) ((u32)&((t *)0)->m)', 'NULL ((void *)0)',
  'INT_MAX 2147483647', 'INT_MIN (-2147483647 - 1)', 'UINT_MAX 4294967295u', 'SHRT_MAX 32767', 'USHRT_MAX 65535', 'UCHAR_MAX 255',
  ...['', '_U8', '_U16', '_U32', '_S8', '_S16', '_S32', '_COMP'].map((s) => `INCBIN${s}(...) {__INCBIN__}`)];

export function analizarArchivos(fuente, archivos, avisar = () => {}) {
  const unidades = [];
  for (const a of archivos) {
    const pp = new Preprocesador({ rutas: [path.join(fuente, 'include'), path.join(fuente, 'src'), fuente], fijas: FIJAS, avisar });
    const an = new Analizador();
    an.analizar(pp.procesar(path.join(fuente, 'src', a)));
    for (const e of an.errores) if (!/item\.h:23|goto no soportado/.test(e)) avisar(`${a}: ${e}`);
    unidades.push({ arch: a, an });
  }
  return unidades;
}

// Direcciones de la ROM para símbolos del código: plantillas, tareas y funciones de sprites
export function direccionesDeMapa(mapa, unidades, avisar = () => {}) {
  // Quetzal tiene algunas funciones repetidas en dos direcciones (p. ej. AnimTask_Splash): la segunda va como alias
  const dir = new Map(), alias = new Map();
  dir.alias = alias;
  const poner = (k, d) => {
    if (!dir.has(k)) { dir.set(k, d); return; }
    if (dir.get(k) !== d) { if (!alias.has(k)) alias.set(k, new Set()); alias.get(k).add(d); }
  };
  const num = (h) => parseInt(h, 16);
  for (const [h, n] of Object.entries(mapa.plantillas)) dir.set(n.split(' ')[0], num(h));
  for (const [h, n] of Object.entries(mapa.tareas)) poner(n, num(h));
  // las rutinas de sprites suelen ser static: se busca en qué archivo está cada una
  for (const [h, n] of Object.entries(mapa.callbacks)) {
    const defs = [];
    for (const u of unidades) {
      const f = u.an.funciones.get(n);
      if (f?.cuerpo) defs.push({ u, f });
    }
    const globales = defs.filter((d) => !d.f.static);
    if (globales.length) { poner(n, num(h)); continue; }
    const archivos = [...new Set(defs.map((d) => d.f.arch))];
    if (archivos.length === 1) poner(`${archivos[0]}:${n}`, num(h));
    else if (archivos.length > 1) {
      // varias static con el mismo nombre: se elige la del archivo cuyas plantillas la usan
      const usos = archivos.filter((a) => {
        const u = defs.find((d) => d.f.arch === a).u;
        return [...u.an.globales.values()].some((g) => g.arch === a && JSON.stringify(g.init ?? '').includes(`"v":"${n}"`));
      });
      if (usos.length === 1) poner(`${usos[0]}:${n}`, num(h));
      else avisar(`rutina ${n} (0x${h}) está en varios archivos: ${archivos.join(', ')}`);
    }
  }
  return dir;
}

export function traducir({ fuente, mapa, extras = {}, raices = [], avisar = console.warn }) {
  const archivos = fs.readdirSync(path.join(fuente, 'src')).filter((f) => /^battle_anim.*\.c$/.test(f)).concat(MOTOR, SOLO_DATOS);
  const unidades = analizarArchivos(fuente, archivos, avisar);
  const direcciones = direccionesDeMapa(mapa, unidades, avisar);
  for (const [k, v] of Object.entries(extras)) direcciones.set(k, typeof v === 'string' ? parseInt(v, 16) : v);
  const gen = new Generador({ unidades, direcciones, alias: direcciones.alias, pegamento: new Set(A_MANO), soloDatos: new Set(SOLO_DATOS), avisar });
  const pedir = (n) => {
    for (const u of unidades) {
      const s = gen.simbolo(n, u);
      if (s && (s.def || s.pegamento || s.fija != null)) return s;
    }
    return null;
  };
  const nombres = [...Object.values(mapa.plantillas).map((n) => n.split(' ')[0]), ...Object.values(mapa.tareas), ...ENTRADAS, ...raices];
  const faltan = [];
  for (const n of new Set(nombres)) {
    if (!pedir(n)) {
      // las rutinas static solo se alcanzan por su plantilla; las demás se buscan por archivo
      faltan.push(n);
    }
  }
  // rutinas de sprites con dirección conocida aunque ninguna plantilla traducida las nombre
  // (las static van como "archivo.c:nombre"; las globales, por nombre)
  const rutinas = new Set(Object.values(mapa.callbacks));
  for (const clave of direcciones.keys()) {
    if (!clave.includes(':')) {
      if (rutinas.has(clave) && !pedir(clave)) faltan.push(clave);
      continue;
    }
    const [a, n] = clave.split(':');
    const u = unidades.find((x) => x.arch === a);
    if (u) gen.simbolo(n, u);
  }
  gen.generar();
  const r = gen.enlazar();
  return { ...r, errores: gen.errores, sinDefinir: gen.sinDefinir, faltan, gen, unidades, direcciones };
}

function base64(b) { return Buffer.from(b.buffer, b.byteOffset, b.byteLength).toString('base64'); }

export function escribirModulo(r, salida, origen) {
  const nombresRt = ['$r8', '$r8s', '$r16', '$r16s', '$r32', '$r32s', '$rf', '$w8', '$w8s', '$w16', '$w16s', '$w32', '$w32s', '$wf', '$wb',
    '$copiar', '$llenar', '$F', '$G', '$pila', '$suelta', '$fallo'];
  const txt = `// Generado por herramientas/traductor/traducir.mjs a partir de ${origen}. No editar a mano.
/* eslint-disable */
export function crear(rt) {
  'use strict';
  const { ${nombresRt.join(', ')} } = rt;

${r.codigo.replace(/^/gm, '  ').replace(/^ +$/gm, '')}
  return {
    f: { ${r.exportar.join(', ')} },
    tabla: [${r.tabla.join(', ')}],
  };
}

export const SIMBOLOS = ${JSON.stringify(r.simbolos)};
export const PEGAMENTO = ${JSON.stringify(r.pegamento)};
export const ESTRUCTURAS = ${JSON.stringify(acomodos(r.unidades))};
export const DATOS = { baseConst: ${r.baseConst}, baseRam: ${r.baseRam}, finRam: ${r.finRam}, constantes: '${base64(r.constantes)}', ram: '${base64(r.ram)}' };
`;
  fs.mkdirSync(path.dirname(salida), { recursive: true });
  fs.writeFileSync(salida, txt);
  return txt.length;
}

if (import.meta.url === `file:///${process.argv[1]?.replace(/\\/g, '/')}` || import.meta.url.endsWith(process.argv[1]?.replace(/\\/g, '/'))) {
  const [fuente, mapaRuta, salida, extrasRuta] = process.argv.slice(2);
  if (!fuente || !mapaRuta || !salida) {
    console.error('uso: node traducir.mjs <fuente> <mapa.json> <salida.js> [simbolos-rom.json]');
    process.exit(1);
  }
  const mapa = JSON.parse(fs.readFileSync(mapaRuta, 'utf8'));
  const avisos = [];
  console.time('traducción');
  const extras = extrasRuta && fs.existsSync(extrasRuta) ? JSON.parse(fs.readFileSync(extrasRuta, 'utf8')) : {};
  const r = traducir({ fuente, mapa, extras, avisar: (m) => avisos.push(m) });
  console.timeEnd('traducción');
  const tam = escribirModulo(r, salida, path.basename(fuente));
  const informe = {
    funciones: r.exportar.length, pegamento: r.pegamento, faltanRom: r.faltanRom, errores: r.errores,
    sinDefinir: Object.fromEntries(r.sinDefinir), faltan: r.faltan, avisos,
  };
  fs.writeFileSync(salida.replace(/\.js$/, '.informe.json'), JSON.stringify(informe, null, 1));
  console.log(`${r.exportar.length} funciones, ${(tam / 1024).toFixed(0)} KB; pegamento ${r.pegamento.length}; faltan en ROM ${r.faltanRom.length}; errores ${r.errores.length}; sin definir ${r.sinDefinir.size}; avisos ${avisos.length}`);
}
