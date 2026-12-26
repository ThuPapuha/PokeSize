// "Pegamento": las funciones del juego que el código traducido llama pero que no se traducen, porque
// dependen del BIOS, del sonido, de los datos de los Pokémon con el formato viejo de Quetzal o de partes
// del combate que la app maneja por su cuenta. Cada una hace lo mismo que la original (simplificado
// donde la app no lo necesita: sin ilusión, sin dinamax, sin concursos).
import { descomprimir, tamDescomprimido } from './descomprimir.js';

// Direcciones de las tablas de Quetzal (formato viejo de pokeemerald-expansion)
export const QUETZAL = {
  frentes: 0x850CE34, espaldas: 0x84F3F88, // { ptr, u16 tamaño, u16 especie } (smol)
  paletas: 0x84F8440, paletasShiny: 0x84FC8F8, // { ptr, u16 etiqueta, u16 } (LZ77)
  coordsFrente: 0x84F0FB8, coordsEspalda: 0x84F27A0, // { u8 tamaño, u8 desplazamiento Y, u16 }
  elevacion: 0x850454C, // u8 por especie (Pokémon que flotan)
  especies: 0x855DA18, // 36 bytes por especie
  movimientos: 0x854FB48, // 24 bytes por movimiento
  // las cuatro tablas de LaunchBattleAnimation (0x80F40C0): punteros a los guiones de animación
  animMovimientos: 0x847F940, // por movimiento (849+ movimientos Z, 884+ Dinamax)
  animEstados: 0x84807E4, // B_ANIM_STATUS_*: envenenado, confuso, quemado, enamorado, dormido, paralizado, congelado...
  animGenerales: 0x848080C, // B_ANIM_*: cambio de características, sustituto, clima, megaevolución, tera...
  animEspeciales: 0x84808FC, // B_ANIM_LVL_UP, cambiar de Pokémon, lanzar Poké Ball, sustituto
  terrenos: 0x853E668, // 10 x { tiles*, mapa*, tilesEntrada*, mapaEntrada*, paleta* } (LZ77)
  iconosObjetos: 0x92CC07C, // { gráfico*, paleta* } por objeto (LZ77, 24x24); el 0 es el signo de interrogación
  nEspecies: 1530, nMovimientos: 849, nAnimMovimientos: 937, nAnimEstados: 10, nAnimGenerales: 60, nAnimEspeciales: 8, nObjetos: 891,
};

// Valores de enum MonData (include/pokemon.h de exp-1.13.2)
const MON = { PERSONALITY: 0, STATUS: 1, OT_ID: 2, HP: 10, IS_SHINY: 11, NICKNAME: 16, SPECIES: 18, HELD_ITEM: 19, EXP: 32,
  POKEBALL: 45, IS_EGG: 52, LEVEL: 62, MAX_HP: 63, SPECIES_OR_EGG: 70, GIGANTAMAX_FACTOR: 101 };
const BALL_POKE = 1; // BALL_POKE en include/pokeball.h (BALL_STRANGE = 0)
const SPECIES_UNOWN = 201;
const MON_PIC_SIZE = 0x800;
const BATTLER_COORD_X_2 = 2;
const MAX_SPRITES = 64;
const RGB_WHITE = 0x7FFF;

// Seno del BIOS (14 bits de fracción, 256 pasos por vuelta)
const SENO = new Int16Array(256);
for (let i = 0; i < 256; i++) SENO[i] = Math.round(Math.sin((i * Math.PI * 2) / 256) * 0x4000);

// Acceso a campos de estructuras con la disposición que calculó el traductor
export function campos(ESTRUCTURAS, n) {
  const leer = (dir, est, campo) => {
    const c = ESTRUCTURAS[est]?.campos[campo];
    if (!c) throw new Error(`no conozco ${est}.${campo}`);
    const [off, tam, bit, bits] = c;
    const a = dir + off;
    const v = tam === 1 ? n.$r8(a) : tam === 2 ? n.$r16(a) : n.$r32(a);
    return bits == null ? v : (v >>> bit) & (bits >= 32 ? 0xFFFFFFFF : (1 << bits) - 1);
  };
  const poner = (dir, est, campo, v) => {
    const c = ESTRUCTURAS[est]?.campos[campo];
    if (!c) throw new Error(`no conozco ${est}.${campo}`);
    const [off, tam, bit, bits] = c;
    const a = dir + off;
    if (bits != null) n.$wb(a, tam, bit, bits, v, false);
    else if (tam === 1) n.$w8(a, v); else if (tam === 2) n.$w16(a, v); else n.$w32(a, v);
  };
  const off = (est, campo) => ESTRUCTURAS[est].campos[campo][0];
  const tam = (est) => ESTRUCTURAS[est].tam;
  return { leer, poner, off, tam };
}

// Copia bytes de JavaScript a la memoria del GBA
export function escribirBytes(n, dst, bytes) {
  const r = n.R[dst >>> 24];
  const o = dst & r.m;
  if (dst >>> 24 !== 4 && dst >>> 24 !== 8 && dst >>> 24 !== 9 && o + bytes.length <= r.u8.length) r.u8.set(bytes, o);
  else for (let i = 0; i < bytes.length; i++) n.$w8(dst + i, bytes[i]);
}

// Zona de memoria libre para lo que arma el pegamento (paletas descomprimidas, plantillas...)
export function crearZona(inicio, fin) {
  let p = inicio;
  return {
    pedir(tam, alin = 4) {
      p = Math.ceil(p / alin) * alin;
      const d = p;
      p += tam;
      if (p > fin) throw new Error('la zona del pegamento se llenó');
      return d;
    },
    get libre() { return fin - p; },
  };
}

/**
 * Instala el pegamento en n.$G.
 * @param n núcleo (nucleo.js)
 * @param f funciones traducidas (crear(n).f)
 * @param M módulo traducido (SIMBOLOS, ESTRUCTURAS)
 * @param o { zona, mon(dir) -> {especie, personalidad, shiny, ps, psMax, nivel, estado, hembra?} | null,
 *            se(id, pan), grito(especie, pan, modo), seSonando(), cajasPs(visibles), habilidad(batallador) }
 */
export function instalarPegamento(n, f, M, o) {
  const S = M.SIMBOLOS;
  const { leer, poner, off, tam } = campos(M.ESTRUCTURAS, n);
  const fn = (nombre) => {
    const k = nombre in f ? nombre : Object.keys(f).find((x) => x.endsWith(`:${nombre}`));
    if (!k) throw new Error(`falta la función traducida ${nombre}`);
    return f[k];
  };
  const sim = (nombre) => {
    const v = S[nombre];
    if (v == null) throw new Error(`falta el símbolo ${nombre}`);
    return v >>> 0;
  };
  const G = n.$G;
  const nada = () => 0;
  const zona = o.zona;

  // ---------------------------------------------------------------- C y BIOS
  G.memcpy = (d, s, t) => { n.$copiar(d, s, t); return d; };
  G.memset = (d, v, t) => { n.$llenar(d, v, t); return d; };
  // Quetzal guarda comprimidas (LZ77) las paletas que en 1.13.2 son crudas. Si se copia una de la ROM
  // a los búferes de paleta, se descomprime antes (así funcionan LoadPalette, LoadPaletteFast y las copias directas).
  const PLTT_A = sim('gPlttBufferUnfaded'), PLTT_B = sim('gPlttBufferFaded');
  const esPaleta = (d) => (d >= PLTT_A && d < PLTT_A + 0x400) || (d >= PLTT_B && d < PLTT_B + 0x400) || (d >>> 24) === 5;
  const paletaComprimida = (src, dst, bytes) => {
    if (((src >>> 24) !== 8 && (src >>> 24) !== 9) || n.$r8(src) !== 0x10 || !esPaleta(dst)) return null;
    const t = n.$r32(src) >>> 8;
    if (t < 32 || t > 0x400 || t % 32) return null;
    const d = descomprimir(n, src);
    if (d.length < bytes) { const r = new Uint8Array(bytes); r.set(d); return r; }
    return d.subarray(0, bytes);
  };
  G.CpuSet = (src, dst, control) => {
    const cuenta = control & 0x1FFFFF, llenar = control & (1 << 24), de32 = control & (1 << 26);
    const paso = de32 ? 4 : 2;
    src = (src & ~(paso - 1)) >>> 0; dst = (dst & ~(paso - 1)) >>> 0;
    if (!llenar) {
      const pal = paletaComprimida(src, dst, cuenta * paso);
      if (pal) escribirBytes(n, dst, pal); else n.$copiar(dst, src, cuenta * paso);
      return;
    }
    const v = de32 ? n.$r32(src) : n.$r16(src);
    for (let i = 0; i < cuenta; i++) if (de32) n.$w32(dst + i * 4, v); else n.$w16(dst + i * 2, v);
  };
  G.CpuFastSet = (src, dst, control) => {
    const cuenta = ((control & 0x1FFFFF) + 7) & ~7, llenar = control & (1 << 24);
    src = (src & ~3) >>> 0; dst = (dst & ~3) >>> 0;
    if (!llenar) {
      const pal = paletaComprimida(src, dst, cuenta * 4);
      if (pal) escribirBytes(n, dst, pal); else n.$copiar(dst, src, cuenta * 4);
      return;
    }
    const v = n.$r32(src);
    for (let i = 0; i < cuenta; i++) n.$w32(dst + i * 4, v);
  };
  G.ObjAffineSet = (src, dst, cuenta, paso) => {
    for (let i = 0; i < cuenta; i++, src += 8) {
      const sx = n.$r16s(src), sy = n.$r16s(src + 2), ang = n.$r16(src + 4) >>> 8;
      const sen = SENO[ang], cos = SENO[(ang + 64) & 255];
      n.$w16(dst, (sx * cos) >> 14); dst += paso;
      n.$w16(dst, (-sx * sen) >> 14); dst += paso;
      n.$w16(dst, (sy * sen) >> 14); dst += paso;
      n.$w16(dst, (sy * cos) >> 14); dst += paso;
    }
  };
  G.ArcTan2 = (x, y) => {
    let a = Math.atan2(y, x);
    if (a < 0) a += Math.PI * 2;
    return Math.round((a / (Math.PI * 2)) * 0x10000) & 0xFFFF;
  };
  G.SoftReset = () => { throw new Error('el juego pidió reiniciarse (SoftReset)'); };
  G.RtcCalcLocalTime = nada;
  // ---------------------------------------------------------------- azar (random.c)
  // SFC32 como el del juego. Random32 está en ensamblador en la fuente (con el paso STREAM1 = 1), así que va aquí.
  const sfc32 = (dir, paso) => {
    const a = n.$r32(dir), b = n.$r32(dir + 4), c = n.$r32(dir + 8), d = n.$r32(dir + 12);
    const r = (a + b + d) >>> 0;
    n.$w32(dir, (b ^ (b >>> 9)) >>> 0);
    n.$w32(dir + 4, Math.imul(c, 9) >>> 0);
    n.$w32(dir + 8, (r + ((c << 21) | (c >>> 11))) >>> 0);
    n.$w32(dir + 12, (d + paso) >>> 0);
    return r;
  };
  const STREAM1 = 1, STREAM2 = 29;
  G.Random32 = () => { o.alAzar?.(); return sfc32(sim('gRngValue'), STREAM1); };
  // SFC32_Seed: como SeedRng y SeedRng2 al arrancar el juego
  const sembrarAzar = (semilla) => {
    for (const [nombre, paso] of [['gRngValue', STREAM1], ['gRng2Value', STREAM2]]) {
      if (S[nombre] == null) continue;
      const dir = sim(nombre);
      n.$w32(dir, 0); n.$w32(dir + 4, 0); n.$w32(dir + 8, semilla >>> 0); n.$w32(dir + 12, paso);
      for (let i = 0; i < 16; i++) sfc32(dir, paso);
    }
  };
  // RandomWeightedArrayDefault: con Random() del juego
  G.RandomWeightedArray = (_etiqueta, suma, cuenta, pesos) => {
    let objetivo = Math.floor((suma * (G.Random32() >>> 16)) / 0x10000);
    for (let i = 0; i < cuenta - 1; i++) { objetivo -= n.$r8(pesos + i); if (objetivo < 0) return i; }
    return cuenta - 1;
  };

  // ---------------------------------------------------------------- descompresión
  const descomp = (src, dst) => escribirBytes(n, dst, descomprimir(n, src));
  G.DecompressDataWithHeaderWram = descomp;
  G.DecompressDataWithHeaderVram = descomp;
  G.LoadCompressedSpriteSheetUsingHeap = (src) => {
    const datos = n.$r32(src);
    const t = tamDescomprimido(n, datos);
    const buf = fn('AllocZeroed_')(Math.max(t, 4), 0);
    descomp(datos, buf);
    const hoja = n.$pila(8);
    n.$w32(hoja, buf); n.$w16(hoja + 4, n.$r16(src + 4)); n.$w16(hoja + 6, n.$r16(src + 6));
    fn('LoadSpriteSheet')(hoja);
    n.$suelta(8);
    fn('Free')(buf);
    return 0;
  };

  // ---------------------------------------------------------------- sonido
  const pan = (p) => Math.max(-1, Math.min(1, ((p << 24) >> 24) / 64));
  G.PlaySE = (id) => o.se?.(id, 0);
  G.PlaySE12WithPanning = (id, p) => o.se?.(id, pan(p));
  G.PlaySE1WithPanning = (id, p) => o.se?.(id, pan(p));
  G.PlaySE2WithPanning = (id, p) => o.se?.(id, pan(p));
  G.IsSEPlaying = () => (o.seSonando?.() ? 1 : 0);
  G.PlayCry_ByMode = (especie, p, modo) => o.grito?.(especie, pan(p), modo); // modo: CRY_MODE_* (Gruñido, Rugido, eco...)
  G.PlayCry_DuckNoRestore = (especie, p, modo) => o.grito?.(especie, pan(p), modo);
  G.IsCryPlaying = nada;
  G.StopCryAndClearCrySongs = nada;
  G.m4aMPlayStop = nada;
  G.m4aMPlayVolumeControl = nada;
  G.SE12PanpotControl = nada;

  // ---------------------------------------------------------------- Pokémon
  const monDe = (dir) => (dir ? o.mon(dir >>> 0) : null);
  G.GetMonData2 = (dir, campo) => {
    const m = monDe(dir);
    if (!m) return 0;
    switch (campo) {
      case MON.SPECIES: case MON.SPECIES_OR_EGG: return m.especie | 0;
      case MON.PERSONALITY: return (m.personalidad ?? 0) >>> 0;
      case MON.IS_SHINY: return m.shiny ? 1 : 0;
      case MON.HP: return m.ps ?? 1;
      case MON.MAX_HP: return m.psMax ?? 1;
      case MON.LEVEL: return m.nivel ?? 50;
      case MON.STATUS: return m.estado ?? 0;
      case MON.POKEBALL: return m.ball ?? BALL_POKE; // enum PokeBall de 1.13.2 (no el número de objeto)
      default: return 0;
    }
  };
  G.IsMonShiny = (dir) => (monDe(dir)?.shiny ? 1 : 0);
  G.GetIllusionMonSpecies = nada;
  G.GetIllusionMonPtr = nada;
  G.SanitizeSpeciesId = (sp) => (sp < QUETZAL.nEspecies ? sp : 0);
  G.IsSpeciesNotUnown = (sp) => (sp !== SPECIES_UNOWN ? 1 : 0);
  G.GetUnownSpeciesId = () => SPECIES_UNOWN;
  G.IsPersonalityFemale = (sp, pers) => {
    const r = n.$r8(QUETZAL.especies + G.SanitizeSpeciesId(sp) * 36 + 0x12);
    if (r === 254) return 1;
    if (r === 0 || r === 255) return 0;
    return (pers & 0xFF) < r ? 1 : 0;
  };
  G.GetBattlerAbility = (b) => o.habilidad?.(b) ?? 0;
  G.GetBattlerHoldEffect = nada;
  G.GetItemHoldEffect = nada;
  // ItemIdToBallId: qué Poké Ball es el objeto (enum PokeBall de 1.13.2); lo dice la app por su nombre
  G.GetItemSecondaryId = (objeto) => o.idBall?.(objeto) ?? 0;
  // Iconos de objetos (item_icon.c está traducido; solo falta de dónde sacar cada icono en la ROM de Quetzal)
  const icono = (objeto, k) => {
    const i = objeto > 0 && objeto < QUETZAL.nObjetos ? objeto : 0;
    return n.$r32(QUETZAL.iconosObjetos + i * 8 + k) || n.$r32(QUETZAL.iconosObjetos + k);
  };
  G.GetItemIconPic = (objeto) => icono(objeto, 0);
  G.GetItemIconPalette = (objeto) => icono(objeto, 4);
  G.IsBattlerTerrainAffected = (_b, bandera) => ((n.$r32(sim('gFieldStatuses')) & bandera) ? 1 : 0);
  // la app no lleva el cariño ni los efectos adicionales de cada movimiento: el clima de los movimientos Dinamax
  // lo anima la app con B_ANIM_SUN_CONTINUES y compañía
  G.GetBattlerAffectionHearts = nada;
  G.MoveHasAdditionalEffect = (mov, efecto) => (o.efectoAdicional?.(mov, efecto) ? 1 : 0);
  G.SwitchTwoBattlersInParty = nada;
  // tablas de movimientos con el formato nuevo (las llena escena.js)
  const MOVS = sim('gMovesInfo'), TAM_MOV = tam('MoveInfo');
  G.GetBattlerMoveTargetType = (_b, mov) => leer(MOVS + mov * TAM_MOV, 'MoveInfo', 'target');
  // Solo lo usa jumpifmovetypeequal, que compara con el byte del guion de Quetzal: tipo con la numeración de
  // Quetzal (Normal = 0). La app puede dar el tipo real del golpe (Bola Clima, Poder Oculto, Teraexplosión...).
  G.GetBattleMoveType = (mov) => o.tipoMovimiento?.() ?? (leer(MOVS + mov * TAM_MOV, 'MoveInfo', 'type') - 1);

  // ---------------------------------------------------------------- gráficos de los Pokémon
  const paletas = new Map(); // puntero de la ROM -> paleta descomprimida en la zona
  G.GetMonSpritePalFromSpeciesAndPersonality = (sp, shiny) => {
    sp = G.SanitizeSpeciesId(sp);
    let ptr = n.$r32((shiny ? QUETZAL.paletasShiny : QUETZAL.paletas) + sp * 8);
    if (!ptr) ptr = n.$r32(QUETZAL.paletas);
    if (!paletas.has(ptr)) {
      const d = zona.pedir(32);
      escribirBytes(n, d, descomprimir(n, ptr).subarray(0, 32));
      paletas.set(ptr, d);
    }
    return paletas.get(ptr);
  };
  G.LoadSpecialPokePic = (dst, sp, _pers, deFrente) => {
    sp = G.SanitizeSpeciesId(sp);
    const tabla = deFrente ? QUETZAL.frentes : QUETZAL.espaldas;
    let ptr = n.$r32(tabla + sp * 8);
    if (!ptr) ptr = n.$r32(tabla);
    descomp(ptr, dst);
  };

  const sprites = sim('gSprites'), TAM_SPRITE = tam('Sprite');
  const sprite = (id) => sprites + id * TAM_SPRITE;
  const idsSprites = sim('gBattlerSpriteIds');
  const datosBatallador = (b) => n.$r32(n.$r32(sim('gBattleSpritesDataPtr')) + off('BattleSpriteData', 'battlerData')) + b * tam('BattleSpriteInfo');
  const gfx = () => n.$r32(sim('gMonSpritesGfxPtr'));
  const gfxPos = (pos) => n.$r32(gfx() + off('MonSpritesGfx', 'spritesGfx') + pos * 4);
  const posicion = (b) => fn('GetBattlerPosition')(b);
  const delJugador = (b) => fn('IsOnPlayerSide')(b);
  const monBatallador = (b) => fn('GetBattlerMon')(b);
  const cargarPaleta = (src, offset, t) => fn('LoadPalette')(src, offset, t);
  const plttSinFundido = sim('gPlttBufferUnfaded'), plttFundido = sim('gPlttBufferFaded');
  const blanquear = (offset) => {
    fn('BlendPalette')(offset, 16, 6, RGB_WHITE);
    n.$copiar(plttSinFundido + offset * 2, plttFundido + offset * 2, 32);
  };

  G.BattleLoadMonSpriteGfx = (dirMon, b) => {
    const m = monDe(dirMon);
    if (!m || !m.especie) return;
    const info = datosBatallador(b);
    const transformado = leer(info, 'BattleSpriteInfo', 'transformSpecies');
    const sp = transformado || m.especie;
    const pers = (m.personalidad ?? 0) >>> 0;
    G.LoadSpecialPokePic(gfxPos(posicion(b)), sp, pers, delJugador(b) ? 0 : 1);
    const off0 = 0x100 + b * 16;
    const pal = G.GetMonSpritePalFromSpeciesAndPersonality(sp, m.shiny ? 1 : 0, pers);
    cargarPaleta(pal, off0, 32);
    cargarPaleta(pal, 0x80 + b * 16, 32);
    if (transformado) blanquear(off0);
  };

  G.HandleSpeciesGfxDataChange = (atk, def, megaEvo, seguirPersonalidad) => {
    const mAtk = monDe(monBatallador(atk)) ?? {}, mDef = monDe(monBatallador(def)) ?? {};
    const info = datosBatallador(atk);
    const pos = posicion(atk);
    let sp, pers, shiny;
    const transformado = leer(info, 'BattleSpriteInfo', 'transformSpecies');
    if (!transformado) { sp = mDef.especie | 0; pers = mAtk.personalidad ?? 0; shiny = mAtk.shiny; }
    else {
      sp = transformado;
      const de = seguirPersonalidad && !megaEvo ? mDef : mAtk;
      pers = de.personalidad ?? 0; shiny = de.shiny;
    }
    G.LoadSpecialPokePic(gfxPos(pos), sp, pers, delJugador(atk) ? 0 : 1);
    const spr = sprite(n.$r8(idsSprites + atk));
    const tile = leer(spr, 'OamData', 'tileNum');
    n.$copiar(0x06010000 + tile * 32, gfxPos(pos), MON_PIC_SIZE);
    const off0 = 0x100 + atk * 16;
    cargarPaleta(G.GetMonSpritePalFromSpeciesAndPersonality(sp, shiny ? 1 : 0, pers), off0, 32);
    if (!megaEvo) { blanquear(off0); poner(info, 'BattleSpriteInfo', 'transformSpecies', sp); }
    poner(spr, 'Sprite', 'y', fn('GetBattlerSpriteDefault_Y')(atk));
    fn('StartSpriteAnim')(spr, 0);
    o.alTransformar?.(atk, sp);
  };

  // Plantilla de sprite de cada posición (lo que hace SetMultiuseSpriteTemplateToPokemon)
  const plantillaMultiuso = sim('gMultiuseSpriteTemplate'), TAM_PLANTILLA = tam('SpriteTemplate');
  const animMonPic = zona.pedir(8);
  n.$w32(animMonPic, 0x00000000); // ANIMCMD_FRAME(0, 0)
  n.$w32(animMonPic + 4, 0x0000FFFF); // ANIMCMD_END
  const animsMonPic = zona.pedir(8);
  n.$w32(animsMonPic, animMonPic); n.$w32(animsMonPic + 4, animMonPic);
  const plantillaAMultiuso = (sp, pos) => {
    n.$copiar(plantillaMultiuso, gfx() + off('MonSpritesGfx', 'templates') + pos * TAM_PLANTILLA, TAM_PLANTILLA);
    poner(plantillaMultiuso, 'SpriteTemplate', 'paletteTag', sp);
    poner(plantillaMultiuso, 'SpriteTemplate', 'anims', animsMonPic);
  };

  G.CreateBattlerSprite = (b) => {
    if (b >= n.$r8(sim('gBattlersCount'))) return;
    const info = datosBatallador(b);
    const y = leer(info, 'BattleSpriteInfo', 'behindSubstitute') ? fn('GetSubstituteSpriteDefault_Y')(b) : fn('GetBattlerSpriteDefault_Y')(b);
    const m = monDe(monBatallador(b));
    if (!m || !m.especie || (!delJugador(b) && !(m.ps ?? 1))) return;
    plantillaAMultiuso(m.especie, posicion(b));
    const id = fn('CreateSprite')(plantillaMultiuso, fn('GetBattlerSpriteCoord')(b, BATTLER_COORD_X_2), y, fn('GetBattlerSpriteSubpriority')(b));
    n.$w8(idsSprites + b, id);
    const spr = sprite(id);
    poner(spr, 'OamData', 'paletteNum', b);
    poner(spr, 'Sprite', 'callback', sim('SpriteCallbackDummy'));
    n.$w16(spr + off('Sprite', 'data'), b);
    n.$w16(spr + off('Sprite', 'data') + 4, m.especie);
    fn('StartSpriteAnim')(spr, 0);
    poner(spr, 'Sprite', 'invisible', leer(info, 'BattleSpriteInfo', 'invisible'));
  };

  // Sustituto: si la ROM no tiene ubicado el muñeco, se recarga el Pokémon
  G.LoadBattleMonGfxAndAnimate = (b, cargarMon, idSprite) => {
    const spr = sprite(idSprite);
    const muneco = o.sustituto?.(delJugador(b));
    if (!cargarMon && muneco) {
      const dst = gfxPos(posicion(b));
      descomp(muneco.gfx, dst);
      cargarPaleta(muneco.paleta, 0x100 + b * 16, 32);
    } else G.BattleLoadMonSpriteGfx(monBatallador(b), b);
    fn('StartSpriteAnim')(spr, 0);
    poner(spr, 'Sprite', 'y', !cargarMon && muneco ? fn('GetSubstituteSpriteDefault_Y')(b) : fn('GetBattlerSpriteDefault_Y')(b));
  };

  G.ClearBehindSubstituteBit = (b) => poner(datosBatallador(b), 'BattleSpriteInfo', 'behindSubstitute', 0);
  G.SpriteCB_SetInvisible = (spr) => poner(spr, 'Sprite', 'invisible', 1);
  // el entrenador que lanza la ball (B_ANIM_BALL_THROW_WITH_TRAINER): la app no dibuja entrenadores en combate
  G.SpriteCB_TrainerThrowObject = (spr) => poner(spr, 'Sprite', 'callback', sim('SpriteCallbackDummy'));
  G.m4aMPlayAllStop = () => { o.pararMusica?.(); return 0; }; // al atraparlo, antes de la fanfarria

  // ---------------------------------------------------------------- lo que la app dibuja por su cuenta
  G.SetBattlerShadowSpriteCallback = nada;
  G.CreateEnemyShadowSprite = nada;
  G.UpdateHealthboxAttribute = nada;
  G.UpdateIndicatorVisibilityAndType = nada;
  // TryToggleHealboxVisibility: con ocultar, prioridad 0 (empieza la animación) las esconde y 1 (termina) las muestra
  G.UpdateOamPriorityInAllHealthboxes = (prioridad, ocultar) => { if (ocultar) o.cajasPs?.(prioridad !== 0); };
  G.DeactivateAllTextPrinters = nada;
  G.LoadContestBgAfterMoveAnim = nada;
  G.DrawMainBattleBackground = () => o.dibujarFondo?.();

  const faltan = M.PEGAMENTO.filter((k) => typeof G[k] !== 'function');
  if (faltan.length) throw new Error(`pegamento sin hacer: ${faltan.join(', ')}`);
  for (const k of ['memcpy', 'memset']) if (typeof G[k] !== 'function') throw new Error(`falta ${k}`);
  return { fn, sim, leer, poner, off, tam, sprite, sembrarAzar };
}
