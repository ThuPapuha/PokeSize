// Escena de combate del GBA: arma la memoria como la deja el juego al empezar un combate, crea los
// sprites de los Pokémon, lanza las animaciones de los movimientos con el código traducido del juego
// (datos/anim/motor.js) y dibuja cada cuadro con ppu.js.
//
// Orden de cada cuadro, como en el juego:
//   VBlank: VBlankCB_Battle (registros de fondo y ventanas, OAM, copias de sprites, paletas, efectos por
//           línea), CopyBufferedValuesToGpuRegs, ProcessDma3Requests.
//   Callbacks (aún en VBlank): guion de la animación, AnimateSprites, BuildOamBuffer, UpdatePaletteFade, RunTasks.
//   Dibujo: 160 líneas, con el DMA de HBlank entre línea y línea.
import { crearNucleo, deBase64 } from './nucleo.js';
import { PPU } from './ppu.js';
import { instalarPegamento, QUETZAL, crearZona, escribirBytes } from './pegamento.js';
import { descomprimir } from './descomprimir.js';

const ZONA = [0x02030000, 0x02040000]; // EWRAM libre (el código traducido llega hasta ~0x02021000)
const HEAP_SIZE = 0x1C300;
const MON_PIC_SIZE = 0x800, MAX_MON_PIC_FRAMES = 2, MAX_BATTLERS = 4, MAX_SPRITES = 64;
const BATTLE_TYPE_DOUBLE = 1;
const MOVE_TRANSFORM = 144;
const TAG_NONE = 0xFFFF;
const TABLAS_ANIM = {
  general: { dir: 'animGenerales', n: 'nAnimGenerales' },
  estado: { dir: 'animEstados', n: 'nAnimEstados' },
  especial: { dir: 'animEspeciales', n: 'nAnimEspeciales' },
};
// LaunchBattleAnimation: animaciones generales durante las que se esconden las cajas de PS
// (TURN_TRAP, LEECH_SEED_DRAIN, MON_HIT, SNATCH_MOVE, FUTURE_SIGHT_HIT, DOOM_DESIRE_HIT, WISH_HEAL, MEGA_EVOLUTION,
// PRIMAL_REVERSION, POWER_CONSTRUCT, ULTRA_BURST, GULP_MISSILE, RAINBOW, SEA_OF_FIRE, SWAMP, TERA_CHARGE)
const GENERALES_SIN_CAJAS = new Set([5, 13, 14, 16, 17, 18, 21, 22, 30, 53, 37, 28, 42, 43, 44, 50]);
const REG = { DISPCNT: 0x00, DISPSTAT: 0x04, VCOUNT: 0x06, BG0HOFS: 0x10, WIN0H: 0x40, WIN1H: 0x42, WIN0V: 0x44, WIN1V: 0x46 };

export class EscenaGba {
  /**
   * @param modulo el módulo traducido (import de datos/anim/motor.js)
   * @param rom bytes de la ROM (completa o la imagen dispersa de datos/anim/rom.bin ya expandida)
   * @param ganchos { se(id, pan), grito(especie, pan, modo), seSonando(), cajasPs(visibles), habilidad(b), sustituto(delJugador) }
   * @param opciones { traza } (ver crearNucleo) y { semilla } para el azar del juego
   */
  constructor(modulo, rom, ganchos = {}, opciones = {}) {
    const enteraYa = rom.length === 0x2000000; // 32 MB: se usa sin copiar (la ROM nunca se escribe)
    const n = this.n = crearNucleo({ ...opciones, rom: enteraYa ? rom : null });
    this.M = modulo;
    if (!enteraYa) n.rom.u8.set(rom.subarray(0, Math.min(rom.length, n.rom.u8.length)));
    const D = modulo.DATOS;
    this.imgConst = deBase64(D.constantes);
    this.imgRam = deBase64(D.ram);
    const motor = modulo.crear(n);
    for (const [d, fn] of motor.tabla) n.registrar(d, fn);
    this.f = motor.f;
    this.ganchos = ganchos;
    // semilla del azar del juego (Random) en cada preparar: un número fijo para repetir lo mismo (pruebas,
    // herramientas); sin ella, una distinta cada vez, como en el juego
    this.semilla = Number.isInteger(opciones.semilla) ? opciones.semilla >>> 0 : null;
    this.usoAzar = false;
    this.mons = new Map(); // dirección de un struct Pokemon -> datos de la app
    this.ppu = new PPU(n);
    this.cuadros = 0;
    this.reiniciarMemoria();
  }

  // Memoria como al encender: datos iniciales del código traducido y lo demás en cero
  reiniciarMemoria() {
    const n = this.n, D = this.M.DATOS;
    for (const k of [2, 3, 4, 5, 6, 7]) n.R[k].u8.fill(0);
    n.R[0xB].u8.fill(0);
    n.R[0xB].u8.set(this.imgConst, D.baseConst - 0x0B000000);
    n.R[2].u8.set(this.imgRam, D.baseRam & 0x3FFFF);
    n.hblank.length = 0;
    n.reiniciarPila();
    this.zona = crearZona(...ZONA);
    this.mons.clear();
    this.p = instalarPegamento(n, this.f, this.M, {
      ...this.ganchos,
      zona: this.zona,
      mon: (d) => this.mons.get(d) ?? null,
      dibujarFondo: () => this.dibujarFondo(),
      tipoMovimiento: () => { this.consultoTipo = true; return this.tipoMovimiento; },
      alAzar: () => { this.usoAzar = true; },
    });
    this.p.sembrarAzar(this.semilla ?? Math.floor(Math.random() * 0x100000000));
    this.usoAzar = false;
    this.llenarTablas();
  }

  // gSpeciesInfo y gMovesInfo con el formato nuevo, a partir de las tablas viejas de Quetzal
  llenarTablas() {
    const n = this.n, { poner, tam, sim } = this.p;
    const r8 = (a) => n.$r8(a), r16 = (a) => n.$r16(a), r32 = (a) => n.$r32(a);
    const ESP = sim('gSpeciesInfo'), TE = tam('SpeciesInfo');
    for (let sp = 0; sp < QUETZAL.nEspecies; sp++) {
      const d = ESP + sp * TE, q = QUETZAL;
      poner(d, 'SpeciesInfo', 'frontPicSize', r8(q.coordsFrente + sp * 4));
      poner(d, 'SpeciesInfo', 'frontPicYOffset', r8(q.coordsFrente + sp * 4 + 1));
      poner(d, 'SpeciesInfo', 'backPicSize', r8(q.coordsEspalda + sp * 4));
      poner(d, 'SpeciesInfo', 'backPicYOffset', r8(q.coordsEspalda + sp * 4 + 1));
      poner(d, 'SpeciesInfo', 'enemyMonElevation', r8(q.elevacion + sp));
      poner(d, 'SpeciesInfo', 'genderRatio', r8(q.especies + sp * 36 + 0x12));
      n.$w8(d + this.p.off('SpeciesInfo', 'types'), r8(q.especies + sp * 36 + 6) + 1);
      n.$w8(d + this.p.off('SpeciesInfo', 'types') + 1, r8(q.especies + sp * 36 + 7) + 1);
      poner(d, 'SpeciesInfo', 'frontPic', r32(q.frentes + sp * 8));
      poner(d, 'SpeciesInfo', 'backPic', r32(q.espaldas + sp * 8));
      poner(d, 'SpeciesInfo', 'palette', r32(q.paletas + sp * 8));
      poner(d, 'SpeciesInfo', 'shinyPalette', r32(q.paletasShiny + sp * 8));
    }
    const MOV = sim('gMovesInfo'), TM = tam('MoveInfo');
    const total = Math.max(QUETZAL.nMovimientos, QUETZAL.nAnimMovimientos);
    for (let m = 0; m < total; m++) {
      const d = MOV + m * TM;
      if (m < QUETZAL.nMovimientos) {
        const p = QUETZAL.movimientos + m * 24;
        poner(d, 'MoveInfo', 'power', r8(p + 2));
        poner(d, 'MoveInfo', 'type', r8(p + 3) + 1); // en Quetzal Normal = 0; en la fuente TYPE_NONE = 0
        poner(d, 'MoveInfo', 'accuracy', r8(p + 4));
        poner(d, 'MoveInfo', 'pp', r8(p + 5));
        poner(d, 'MoveInfo', 'target', r16(p + 8));
        poner(d, 'MoveInfo', 'priority', r8(p + 10) & 15);
        poner(d, 'MoveInfo', 'category', r8(p + 11));
        poner(d, 'MoveInfo', 'argument', r8(p + 12));
        poner(d, 'MoveInfo', 'strikeCount', (r8(p + 18) >> 5) & 7);
      }
      if (m < QUETZAL.nAnimMovimientos) poner(d, 'MoveInfo', 'battleAnimScript', r32(QUETZAL.animMovimientos + m * 4));
    }
  }

  /**
   * Prepara un combate.
   * @param opciones { jugador: [mon, mon?], rival: [mon, mon?], terreno (0-9), dobles }
   *   mon = { especie, personalidad, shiny, ps, psMax, nivel, estado }
   */
  preparar({ jugador = [], rival = [], terreno = 9, dobles = false } = {}) {
    this.reiniciarMemoria();
    const n = this.n, f = this.f, { fn, sim, poner, off, tam } = this.p;
    fn('InitGpuRegManager')();
    fn('InitHeap')(sim('gHeap'), HEAP_SIZE);
    fn('ResetSpriteData')();
    fn('ResetTasks')();
    fn('ResetPaletteFade')();
    fn('FreeAllSpritePalettes')();
    fn('ScanlineEffect_Clear')();
    n.$w8(sim('gReservedSpritePaletteCount'), MAX_BATTLERS);
    poner(sim('gMain'), 'Main', 'inBattle', 1);

    // estructuras que el combate reserva en el montón (AllocateBattleResources, antes de los fondos)
    const alloc = (t) => fn('AllocZeroed_')(t, 0);
    n.$w32(sim('gBattleStruct'), alloc(tam('BattleStruct')));
    n.$w32(sim('gBattleAnimBgTileBuffer'), alloc(0x2000));
    n.$w32(sim('gBattleAnimBgTilemapBuffer'), alloc(0x1000));
    fn('InitBattleBgsVideo')();
    const datos = alloc(tam('BattleSpriteData'));
    n.$w32(sim('gBattleSpritesDataPtr'), datos);
    poner(datos, 'BattleSpriteData', 'battlerData', alloc(tam('BattleSpriteInfo') * MAX_BATTLERS));
    poner(datos, 'BattleSpriteData', 'healthBoxesData', alloc(tam('BattleHealthboxInfo') * MAX_BATTLERS));
    poner(datos, 'BattleSpriteData', 'animationData', alloc(tam('BattleAnimationInfo')));
    poner(datos, 'BattleSpriteData', 'battleBars', alloc(tam('BattleBarInfo') * MAX_BATTLERS));
    this.prepararGfxMons();

    // batalladores: 0 jugador izquierda, 1 rival izquierda, 2 jugador derecha, 3 rival derecha
    const cuantos = dobles ? 4 : 2;
    n.$w8(sim('gBattlersCount'), cuantos);
    n.$w32(sim('gBattleTypeFlags'), dobles ? BATTLE_TYPE_DOUBLE : 0);
    n.$w8(sim('gBattleEnvironment'), terreno);
    const TP = tam('Pokemon'), TB = tam('BattlePokemon');
    this.batalladores = [];
    // como InitBattleControllers: las posiciones sin batallador quedan en 0xFF (IsBattlerSpritePresent da FALSE);
    // su sprite apunta al sprite vacío, para que nada toque el de otro Pokémon
    for (let b = 0; b < MAX_BATTLERS; b++) {
      n.$w8(sim('gBattlerPositions') + b, 0xFF);
      n.$w8(sim('gBattlerSpriteIds') + b, MAX_SPRITES);
    }
    n.$w32(sim('gAbsentBattlerFlags'), 0);
    for (let b = 0; b < cuantos; b++) {
      const delJugador = !(b & 1), indice = b >> 1;
      const mon = (delJugador ? jugador : rival)[indice] ?? null;
      n.$w8(sim('gBattlerPositions') + b, b);
      n.$w16(sim('gBattlerPartyIndexes') + b * 2, indice);
      const dirMon = sim(delJugador ? 'gPlayerParty' : 'gEnemyParty') + indice * TP;
      if (mon) this.mons.set(dirMon, mon);
      this.batalladores.push({ mon, dirMon });
      const bm = sim('gBattleMons') + b * TB;
      if (mon) {
        poner(bm, 'BattlePokemon', 'species', mon.especie);
        poner(bm, 'BattlePokemon', 'hp', mon.ps ?? 1);
        poner(bm, 'BattlePokemon', 'maxHP', mon.psMax ?? 1);
        poner(bm, 'BattlePokemon', 'level', mon.nivel ?? 50);
        poner(bm, 'BattlePokemon', 'personality', (mon.personalidad ?? 0) >>> 0);
        poner(bm, 'BattlePokemon', 'isShiny', mon.shiny ? 1 : 0);
        const t = off('BattlePokemon', 'types');
        n.$w8(bm + t, n.$r8(QUETZAL.especies + mon.especie * 36 + 6) + 1);
        n.$w8(bm + t + 1, n.$r8(QUETZAL.especies + mon.especie * 36 + 7) + 1);
      } else {
        n.$w32(sim('gAbsentBattlerFlags'), n.$r32(sim('gAbsentBattlerFlags')) | (1 << b));
      }
    }

    this.dibujarFondo();
    for (const k of [0, 1, 2, 3]) fn('ShowBg')(k);
    // lo que dejan BattleIntroSlide* y BattleIntroSlideEnd al terminar la entrada del combate
    const reg = fn('SetGpuReg');
    fn('SetBgAttribute')(1, 1, 0); // BG_ATTR_CHARBASEINDEX
    fn('SetBgAttribute')(2, 1, 0);
    reg(0x0A, 0x9C00); // BG1CNT: prioridad 0, tiles 0, mapa 28, 256x512
    reg(0x0C, 0x5E00); // BG2CNT: prioridad 0, tiles 0, mapa 30, 512x256
    reg(0x50, 0); reg(0x52, 0); reg(0x54, 0); // BLDCNT, BLDALPHA, BLDY
    reg(0x48, 0x3F3F); // WININ: todo dentro de WIN0 y WIN1
    reg(0x4A, 0x3F3F); // WINOUT: todo fuera y dentro de la ventana de sprites
    for (let b = 0; b < cuantos; b++) {
      if (!this.batalladores[b].mon) continue;
      n.$G.BattleLoadMonSpriteGfx(this.batalladores[b].dirMon, b);
      n.$G.CreateBattlerSprite(b);
    }
    this.animando = false;
    this.afinSuspendido = false;
    this.spritesTera = null;
    this.paso(); this.paso();
    void f;
  }

  // Lo que hace AllocateMonSpritesGfx: un búfer de dibujo por posición y su plantilla de sprite
  prepararGfxMons() {
    const n = this.n, { fn, sim, poner, off, tam } = this.p;
    const alloc = (t) => fn('AllocZeroed_')(t, 0);
    const g = alloc(tam('MonSpritesGfx'));
    n.$w32(sim('gMonSpritesGfxPtr'), g);
    const primero = alloc(MON_PIC_SIZE * MAX_MON_PIC_FRAMES * MAX_BATTLERS);
    poner(g, 'MonSpritesGfx', 'firstDecompressed', primero);
    // gOamData_BattleSpritePlayerSide / OpponentSide (battle_main.c): afín normal, 64x64, prioridad 2
    const oam = this.zona.pedir(16);
    for (const [i, pal] of [[0, 2], [1, 0]]) {
      const o = oam + i * 8;
      poner(o, 'OamData', 'affineMode', 1);
      poner(o, 'OamData', 'shape', 0);
      poner(o, 'OamData', 'size', 3);
      poner(o, 'OamData', 'priority', 2);
      poner(o, 'OamData', 'paletteNum', pal);
    }
    const TT = tam('SpriteTemplate'), TF = tam('SpriteFrameImage');
    for (let pos = 0; pos < MAX_BATTLERS; pos++) {
      const gfx = primero + pos * MON_PIC_SIZE * MAX_MON_PIC_FRAMES;
      n.$w32(g + off('MonSpritesGfx', 'spritesGfx') + pos * 4, gfx);
      const cuadros = g + off('MonSpritesGfx', 'frameImages') + pos * MAX_MON_PIC_FRAMES * TF;
      for (let j = 0; j < MAX_MON_PIC_FRAMES; j++) {
        poner(cuadros + j * TF, 'SpriteFrameImage', 'data', gfx + j * MON_PIC_SIZE);
        poner(cuadros + j * TF, 'SpriteFrameImage', 'size', MON_PIC_SIZE);
      }
      const t = g + off('MonSpritesGfx', 'templates') + pos * TT;
      const delJugador = !(pos & 1);
      poner(t, 'SpriteTemplate', 'tileTag', TAG_NONE);
      poner(t, 'SpriteTemplate', 'paletteTag', 0);
      poner(t, 'SpriteTemplate', 'oam', oam + (delJugador ? 0 : 8));
      poner(t, 'SpriteTemplate', 'anims', 0);
      poner(t, 'SpriteTemplate', 'images', cuadros);
      poner(t, 'SpriteTemplate', 'affineAnims', sim(delJugador ? 'gAffineAnims_BattleSpritePlayerSide' : 'gAffineAnims_BattleSpriteOpponentSide'));
      poner(t, 'SpriteTemplate', 'callback', sim('SpriteCallbackDummy'));
    }
  }

  // Terreno de fondo en el BG3 (DrawMainBattleBackground): tiles en el bloque 2, mapa en la pantalla 26
  dibujarFondo() {
    const n = this.n;
    const terreno = Math.min(9, n.$r8(this.p.sim('gBattleEnvironment')));
    const e = QUETZAL.terrenos + terreno * 20;
    escribirBytes(n, 0x06008000, descomprimir(n, n.$r32(e)));
    escribirBytes(n, 0x0600D000, descomprimir(n, n.$r32(e + 4)));
    const pal = descomprimir(n, n.$r32(e + 16));
    const tmp = this.paletaTemporal ??= this.zona.pedir(0x60);
    escribirBytes(n, tmp, pal.subarray(0, 0x60));
    this.p.fn('LoadPalette')(tmp, 0x20, 0x60);
  }

  // ---------------------------------------------------------------- animaciones
  // Lo que hacen Controller_DoMoveAnimation + DoMoveAnim + LaunchBattleAnimation para un movimiento
  // tipo: el del golpe con la numeración de Quetzal (Normal = 0), si no es el de la tabla
  lanzarMovimiento(mov, atacante = 0, objetivo = 1, { turno = 0, potencia = 0, dano = 0, amistad = 255, tipo = null } = {}) {
    const n = this.n, { fn, sim } = this.p;
    if (!Number.isInteger(mov) || mov <= 0 || mov >= QUETZAL.nAnimMovimientos) return false;
    const script = n.$r32(QUETZAL.animMovimientos + mov * 4);
    if (!script) return false;
    this.tipoMovimiento = Number.isInteger(tipo) ? tipo : null;
    n.$w16(sim('gCurrentMove'), mov);
    n.$w8(sim('gBattlerAttacker'), atacante);
    n.$w8(sim('gBattlerTarget'), objetivo);
    n.$w8(sim('gAnimMoveTurn'), turno);
    n.$w16(sim('gAnimMovePower'), potencia);
    n.$w32(sim('gAnimMoveDmg'), dano);
    n.$w8(sim('gAnimFriendship'), amistad);
    n.$w32(sim('gAnimDisableStructPtr'), sim('gDisableStructs') + atacante * this.p.tam('DisableStruct'));
    this.modoAfin(0);
    this.afinSuspendido = true;
    n.$w8(sim('gBattleAnimAttacker'), atacante);
    n.$w8(sim('gBattleAnimTarget'), objetivo);
    this.iniciarGuion(script, mov, mov !== MOVE_TRANSFORM);
    return true;
  }

  /**
   * Animaciones que no son de un movimiento, como las lanza el juego:
   *  - 'general': TryHandleLaunchBattleTableAnimation (B_ANIM_*; arg va en animationData->animArg)
   *  - 'estado': LaunchStatusAnimation (B_ANIM_STATUS_*; atacante y objetivo son el mismo)
   *  - 'especial': InitAndLaunchSpecialAnimation (B_ANIM_LVL_UP, B_ANIM_MON_TO_SUBSTITUTE...)
   */
  // bola: para B_ANIM_BALL_THROW, { objeto, caso }: la Poké Ball lanzada (gLastUsedItem) y cómo termina
  // (ballThrowCaseId: 0-3 sacudidas y se escapa, 4 atrapado), como lo deja PlayerHandleBallThrowAnim
  lanzarAnimacion(tabla, id, atacante = 0, objetivo = atacante, { arg = 0, bola = null } = {}) {
    const n = this.n, { sim, poner, off } = this.p;
    const t = typeof tabla === 'string' && Object.hasOwn(TABLAS_ANIM, tabla) ? TABLAS_ANIM[tabla] : null;
    if (!t || !Number.isInteger(id) || id < 0 || id >= QUETZAL[t.n]) return false;
    if (![atacante, objetivo].every((b) => Number.isInteger(b) && b >= 0 && b < n.$r8(sim('gBattlersCount')))) return false;
    const script = n.$r32(QUETZAL[t.dir] + id * 4);
    if (!script) return false;
    this.tipoMovimiento = null;
    if (tabla === 'estado') objetivo = atacante;
    // Tera puede ocultar también a otro combatiente. Conservar el estado de
    // todos los presentes, incluidos los que ya estaban ocultos antes del efecto.
    if (tabla === 'general' && (id === 50 || id === 51)) {
      this.spritesTera = [];
      for (let b = 0; b < n.$r8(sim('gBattlersCount')); b++) {
        const idSprite = n.$r8(sim('gBattlerSpriteIds') + b);
        if (idSprite >= MAX_SPRITES) continue;
        const spr = this.p.sprite(idSprite);
        this.spritesTera.push({ spr, callback: this.p.leer(spr, 'Sprite', 'callback'), invisible: this.p.leer(spr, 'Sprite', 'invisible') });
      }
    }
    const datos = n.$r32(sim('gBattleSpritesDataPtr'));
    const info = n.$r32(datos + off('BattleSpriteData', 'animationData'));
    poner(info, 'BattleAnimationInfo', 'animArg', arg & 0xFFFF);
    if (bola) {
      n.$w16(sim('gLastUsedItem'), bola.objeto & 0xFFFF);
      poner(info, 'BattleAnimationInfo', 'ballThrowCaseId', bola.caso & 0x3F);
      poner(info, 'BattleAnimationInfo', 'isCriticalCapture', 0);
      poner(info, 'BattleAnimationInfo', 'criticalCaptureSuccess', 0);
      n.$w8(sim('gDoingBattleAnim'), 1); // lo apaga el código de la Poké Ball cuando la pelea puede seguir
    }
    n.$w8(sim('gBattleAnimAttacker'), atacante);
    n.$w8(sim('gBattleAnimTarget'), objetivo);
    this.iniciarGuion(script, 0, tabla === 'general' && GENERALES_SIN_CAJAS.has(id));
    return true;
  }

  iniciarGuion(script, mov, ocultarCajas) {
    const n = this.n, { fn, sim } = this.p;
    n.$w8(sim('battle_anim.c:sAnimHideHpBoxes'), ocultarCajas ? 1 : 0);
    fn('InitPrioritiesForVisibleBattlers')();
    n.$G.UpdateOamPriorityInAllHealthboxes(0, ocultarCajas ? 1 : 0);
    for (let b = 0; b < MAX_BATTLERS; b++) n.$w16(sim('gAnimBattlerSpecies') + b * 2, this.batalladores?.[b]?.mon?.especie ?? 0);
    n.$w16(sim('gAnimMoveIndex'), mov);
    n.$llenar(sim('gBattleAnimArgs'), 0, 16);
    n.$w8(sim('battle_anim.c:sMonAnimTaskIdArray'), 0xFF);
    n.$w8(sim('battle_anim.c:sMonAnimTaskIdArray') + 1, 0xFF);
    n.$w32(sim('battle_anim.c:sBattleAnimScriptPtr'), script);
    n.$w8(sim('gAnimScriptActive'), 1);
    n.$w8(sim('battle_anim.c:sAnimFramesToWait'), 0);
    n.$w32(sim('gAnimScriptCallback'), sim('battle_anim.c:RunAnimScriptCommand'));
    n.$llenar(sim('battle_anim.c:sAnimSpriteIndexArray'), 0xFF, 16);
    for (const k of ['gBattle_WIN0H', 'gBattle_WIN0V', 'gBattle_WIN1H', 'gBattle_WIN1V']) n.$w16(sim(k), 0);
    this.animando = true;
  }

  // La pelea espera a la animación: el código de la Poké Ball lo apaga antes de terminar (al atraparlo, cuando suena
  // la fanfarria; la ball se queda en el suelo mientras sale el texto)
  get haciendoAnim() { return this.n.$r8(this.p.sim('gDoingBattleAnim')) !== 0; }

  // SetBattlerSpriteAffineMode
  modoAfin(modo) {
    const n = this.n, { fn, sim, sprite, poner, leer, tam } = this.p;
    const cajas = n.$r32(n.$r32(sim('gBattleSpritesDataPtr')) + this.p.off('BattleSpriteData', 'healthBoxesData'));
    const TH = tam('BattleHealthboxInfo');
    for (let b = 0; b < n.$r8(sim('gBattlersCount')); b++) {
      if (!fn('IsBattlerSpritePresent')(b)) continue;
      const spr = sprite(n.$r8(sim('gBattlerSpriteIds') + b));
      poner(spr, 'OamData', 'affineMode', modo);
      if (modo === 0) {
        poner(cajas + b * TH, 'BattleHealthboxInfo', 'matrixNum', leer(spr, 'OamData', 'matrixNum'));
        poner(spr, 'OamData', 'matrixNum', 0);
      } else poner(spr, 'OamData', 'matrixNum', leer(cajas + b * TH, 'BattleHealthboxInfo', 'matrixNum'));
    }
  }

  get activa() { return this.n.$r8(this.p.sim('gAnimScriptActive')) !== 0; }

  // ---------------------------------------------------------------- un cuadro
  paso({ dibujar = true } = {}) {
    const n = this.n, io = n.io.dv, { fn, sim } = this.p;
    n.reiniciarPila();
    // VBlank
    io.setUint16(REG.VCOUNT, 161, true);
    io.setUint16(REG.DISPSTAT, io.getUint16(REG.DISPSTAT, true) | 1, true);
    n.enVBlank();
    // como el juego, el azar avanza en cada VBlank; eso no cuenta como que la animación use el azar
    const usado = this.usoAzar;
    fn('Random')();
    this.usoAzar = usado;
    const reg = fn('SetGpuReg');
    for (let k = 0; k < 4; k++) {
      reg(REG.BG0HOFS + k * 4, n.$r16(sim(`gBattle_BG${k}_X`)));
      reg(REG.BG0HOFS + k * 4 + 2, n.$r16(sim(`gBattle_BG${k}_Y`)));
    }
    reg(REG.WIN0H, n.$r16(sim('gBattle_WIN0H')));
    reg(REG.WIN0V, n.$r16(sim('gBattle_WIN0V')));
    reg(REG.WIN1H, n.$r16(sim('gBattle_WIN1H')));
    reg(REG.WIN1V, n.$r16(sim('gBattle_WIN1V')));
    fn('LoadOam')();
    fn('ProcessSpriteCopyRequests')();
    fn('TransferPlttBuffer')();
    fn('ScanlineEffect_InitHBlankDmaTransfer')();
    fn('CopyBufferedValuesToGpuRegs')();
    fn('ProcessDma3Requests')();
    // callbacks del combate
    if (this.animando) {
      if (n.$r8(sim('gAnimScriptActive'))) n.$F(n.$r32(sim('gAnimScriptCallback')))();
      if (!n.$r8(sim('gAnimScriptActive'))) {
        this.animando = false;
        // Solo los movimientos guardan las matrices. Restaurarlas tras una Ball
        // asignaba al rival la matriz 0, compartida con el Pokémon del jugador.
        if (this.afinSuspendido) { this.modoAfin(1); this.afinSuspendido = false; }
        for (const { spr, callback, invisible } of this.spritesTera ?? []) {
          if (this.p.leer(spr, 'Sprite', 'callback') === sim('SpriteCB_SetInvisible')) {
            this.p.poner(spr, 'Sprite', 'callback', callback);
            this.p.poner(spr, 'Sprite', 'invisible', invisible);
          }
        }
        this.spritesTera = null;
        this.alTerminar?.();
      }
    }
    fn('AnimateSprites')();
    fn('BuildOamBuffer')();
    fn('UpdatePaletteFade')();
    fn('RunTasks')();
    // dibujo
    io.setUint16(REG.DISPSTAT, io.getUint16(REG.DISPSTAT, true) & ~1, true);
    if (dibujar) this.ppu.cuadro();
    else for (let y = 0; y < 160; y++) n.finDeLinea();
    io.setUint16(REG.VCOUNT, 160, true);
    this.cuadros++;
  }

  get pantalla() { return this.ppu.salida; }
}
