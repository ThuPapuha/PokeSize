// La escena del combate dibujada con el código del juego traducido (publico/gba): el terreno, los Pokémon y las
// animaciones de los movimientos salen como en Quetzal. combate.js pinta encima las cajas de PS, la caja de
// texto y los menús. Necesita datos/anim/motor.js y datos/anim/rom.bin (ver herramientas/romDispersa.mjs);
// si no están, combate.js sigue con las animaciones aproximadas de animacion.js.
import { EscenaGba } from './gba/escena.js';
import { expandirRom } from './gba/romDispersa.js';

const ANCHO = 240, ALTO = 160;
// La ventana enumera rival y jugador por columnas, de izquierda a derecha. El GBA
// enumera desde la perspectiva de cada entrenador: el rival 1 está a nuestra derecha.
const INDIVIDUAL = [1, 0], DOBLE = [3, 0, 1, 2];
// Las dos cajas propias empiezan en la fila 61. Subir los rivales lo justo
// para despejar sus pies, sin cortar los sprites altos por el borde superior.
export function centroDoble(pant, y) {
  if (pant === 0) return { x: 148, y: Math.max(32, y - 6) };
  if (pant === 2) return { x: 205, y: Math.max(32, y - 11) };
  return { x: pant === 1 ? 32 : 90, y };
}
const N_ESPECIES = 1530;
const B_ANIM_BALL_THROW = 3; // tabla especial
const RGB_BLANCO = 0x7FFF;
const ESCALA_NORMAL = 0x100;
const REG = { DISPCNT: 0x00, WININ: 0x48, WINOUT: 0x4A };
const DISPCNT_WIN0 = 0x2000;
const WIN_TODO = 0x3F, WIN_SIN_OBJ = 0x2F;

let carga = null;
// Carga una sola vez el motor (1.8 MB de JavaScript) y la ROM dispersa
export function cargarMotorGba() {
  carga ??= (async () => {
    const [modulo, r] = await Promise.all([import('/datos/anim/motor.js'), fetch('/datos/anim/rom.bin')]);
    if (!r.ok) throw new Error(`no hay datos/anim/rom.bin (${r.status})`);
    return { modulo, rom: expandirRom(new Uint8Array(await r.arrayBuffer())) };
  })();
  return carga;
}

const entero = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;

export class EscenaCombate {
  // ganchos: { se(id, pan), idBall(objeto), pararMusica() } para cambiar lo que hacen los sonidos y la Poké Ball
  constructor({ modulo, rom }, sonido, ganchos = {}) {
    this.cajasVisibles = true;
    this.esc = new EscenaGba(modulo, rom, {
      se: ganchos.se ?? ((id, pan) => sonido?.se(id, pan)),
      idBall: ganchos.idBall,
      pararMusica: ganchos.pararMusica,
      // los movimientos que usan el grito (Gruñido, Rugido, Vozarrón, Canto Mortal...) con su modo
      grito: (especie, pan, modo) => sonido?.grito(especie, pan, modo),
      cajasPs: (visibles) => { this.cajasVisibles = Boolean(visibles); },
    });
    this.lienzo = document.createElement('canvas');
    this.lienzo.width = ANCHO;
    this.lienzo.height = ALTO;
    this.g = this.lienzo.getContext('2d');
    const p = this.esc.pantalla;
    this.imagen = new ImageData(new Uint8ClampedArray(p.buffer, p.byteOffset, ANCHO * ALTO * 4), ANCHO, ALTO);
    this.terreno = 0;
    this.batallador = INDIVIDUAL;
    this.mons = [null, null]; // por pantalla: { especie } o null
    this.clave = '';
    this.pendiente = false;
    this.siguientes = []; // animaciones que van una detrás de otra (p. ej. carga y activación de la Teracristalización)
  }

  get animando() { return this.esc.animando || this.siguientes.length > 0; }

  // Empieza un combate (terreno 0-9, como gBattleEnvironment)
  empezar(terreno, doble = false) {
    this.terreno = entero(terreno, 0, 9) ? terreno : 0;
    this.batallador = doble ? DOBLE : INDIVIDUAL;
    this.mons = this.batallador.map(() => null);
    this.clave = '';
    this.cajasVisibles = true;
    this.rehacer();
  }

  // Pokémon en pantalla: si cambió alguno se rehace la escena (8 ms), pero nunca a mitad de una animación
  ponerMons(lista) {
    const mons = this.batallador.map((_, p) => {
      const m = lista[p];
      return m && entero(m.especie, 1, N_ESPECIES - 1) ? { especie: m.especie, shiny: m.shiny === true } : null;
    });
    const clave = JSON.stringify(mons);
    if (clave === this.clave) return;
    this.mons = mons;
    this.clave = clave;
    if (this.animando) this.pendiente = true;
    else this.rehacer();
  }

  rehacer() {
    this.pendiente = false;
    this.siguientes = [];
    const mon = (m) => (m ? { especie: m.especie, shiny: m.shiny, personalidad: 0, ps: 1, psMax: 1, nivel: 50 } : null);
    // Conservar los huecos cuando cae un Pokémon: su compañero no cambia de puesto.
    const porId = [];
    this.batallador.forEach((b, i) => { porId[b] = mon(this.mons[i]); });
    this.blancoPrevio = [];
    this.cajasVisibles = true;
    this.esc.preparar({
      dobles: this.batallador === DOBLE,
      jugador: [porId[0], porId[2]],
      rival: [porId[1], porId[3]],
      terreno: this.terreno,
    });
    this.recien = true;
  }

  // Lanza la animación de un movimiento; devuelve false si no hay (o si falta algún Pokémon)
  movimiento(id, { atacante, objetivo, tipo = null, turno = 0 }) {
    if (this.animando || this.pendiente) return false;
    if (!this.mons[atacante]) return false;
    const atk = this.batallador[atacante];
    const def = this.mons[objetivo] ? this.batallador[objetivo] : atk ^ 1;
    try {
      return this.esc.lanzarMovimiento(id, atk, def, { turno: Math.min(turno, 1), tipo: entero(tipo, 0, 18) ? tipo : null });
    } catch (e) {
      console.warn('Animación', id, e.message);
      this.rehacer();
      return false;
    }
  }

  /**
   * Animaciones del juego que no son de un movimiento (B_ANIM_* de las tablas general, estado y especial).
   * lista: [{ tabla, id, pant, objetivo, arg, batalladoresEnArg }]; se lanzan una tras otra. Devuelve false si no se pudo.
   * batalladoresEnArg: la animación toma atacante y objetivo de animArg (AnimTask_GetBattlersFromArg, p. ej. Drenadoras).
   */
  animaciones(lista) {
    if (this.animando || this.pendiente) return false;
    const validas = lista.filter((a) => a && this.mons[a.pant]);
    if (!validas.length) return false;
    this.siguientes = validas.slice(1);
    return this.lanzar(validas[0]);
  }

  lanzar({ tabla, id, pant, objetivo = pant, arg = 0, batalladoresEnArg = false }) {
    if (!this.mons[pant]) return false;
    const atk = this.batallador[pant];
    const def = this.mons[objetivo] ? this.batallador[objetivo] : atk;
    try {
      return this.esc.lanzarAnimacion(tabla, id, atk, def, { arg: batalladoresEnArg ? atk | (def << 8) : arg });
    } catch (e) {
      console.warn('Animación', tabla, id, e.message);
      this.siguientes = [];
      this.rehacer();
      return false;
    }
  }

  /**
   * Cambio de forma con la animación del juego (megaevolución, regresión primigenia, Ultraexplosión,
   * Teracristalización, Gigamax...). La especie nueva se pone sin rehacer la escena: la animación cambia el
   * sprite a mitad de camino (HandleSpeciesGfxDataChange), como en el juego.
   */
  cambiarForma(pant, especie, lista) {
    if (this.animando || this.pendiente || !this.mons[pant] || !entero(especie, 1, N_ESPECIES - 1)) return false;
    const b = this.esc.batalladores?.[this.batallador[pant]];
    if (!b?.mon) return false;
    b.mon.especie = especie;
    this.mons[pant] = { ...this.mons[pant], especie };
    this.clave = JSON.stringify(this.mons);
    if (this.animaciones(lista.map((a) => ({ ...a, pant })))) return true;
    this.rehacer();
    return false;
  }

  /**
   * Lanzar una Poké Ball (B_ANIM_BALL_THROW, el código de battle_anim_throw.c): de pant a objetivo, con el objeto
   * de la ball y el final (caso 0-3: se sacude tantas veces y se escapa; 4: se sacude 3 y queda atrapado).
   */
  lanzarBall(pant, objetivo, { objeto, caso }) {
    if (this.animando || this.pendiente || !this.mons[objetivo] || !entero(caso, 0, 4)) return false;
    const atk = this.mons[pant] ? this.batallador[pant] : this.batallador[objetivo] ^ 1;
    try {
      return this.esc.lanzarAnimacion('especial', B_ANIM_BALL_THROW, atk, this.batallador[objetivo], { bola: { objeto, caso } });
    } catch (e) {
      console.warn('Poké Ball', e.message);
      this.rehacer();
      return false;
    }
  }

  // ¿Sigue la animación deteniendo la pelea? (la Poké Ball lo apaga antes de terminar)
  get haciendoAnim() { return this.esc.haciendoAnim; }

  // Corta la animación en curso (al cerrar la ventana o si algo falla)
  terminar() {
    this.siguientes = [];
    if (this.esc.animando || this.pendiente) this.rehacer();
  }

  /**
   * Un cuadro. efectos: por pantalla { oculto, tipo, f } con los efectos simples de combate.js
   * (entra, sale, cae, golpe, forma, ataca), que se hacen moviendo el sprite del Pokémon del juego.
   */
  paso(efectos, dibujar) {
    try {
      // la siguiente de la cola; si mientras tanto cambiaron los Pokémon, se descarta y se rehace la escena
      if (!this.esc.animando && this.siguientes.length && !this.pendiente) this.lanzar(this.siguientes.shift());
      if (!this.esc.animando) {
        if (this.pendiente) this.rehacer();
        this.aplicarEfectos(efectos);
        // recién armada, el OAM todavía muestra los Pokémon enteros: un cuadro sin dibujar para que se ponga al día
        if (this.recien) { this.esc.paso({ dibujar: false }); this.aplicarEfectos(efectos); }
      }
      this.recien = false;
      this.esc.paso({ dibujar });
    } catch (e) {
      console.warn('Escena del combate:', e.message);
      this.rehacer();
    }
  }

  aplicarEfectos(efectos) {
    const { n, p } = this.esc;
    const { fn, sim, sprite, poner } = p;
    let ventana = null;
    for (const [pant, b] of this.batallador.entries()) {
      if (!this.mons[pant] || !fn('IsBattlerSpritePresent')(b)) continue;
      const id = n.$r8(sim('gBattlerSpriteIds') + b);
      const s = sprite(id);
      if (this.batallador === DOBLE && !(pant & 1)) {
        const c = centroDoble(pant, fn('GetBattlerSpriteDefault_Y')(b));
        poner(s, 'Sprite', 'x', c.x);
        poner(s, 'Sprite', 'y', c.y);
      }
      const ef = efectos?.[pant] ?? {};
      const f = Number.isFinite(ef.f) ? Math.max(0, Math.min(1, ef.f)) : 1;
      let x2 = 0, y2 = 0, invisible = Boolean(ef.oculto), escala = 1, blanco = 0;
      switch (ef.tipo) {
        // el OAM va un cuadro atrás de lo que se pide: en el primero todavía no está achicado
        case 'entra': escala = Math.max(0.1, f); blanco = 1 - f; invisible ||= f === 0; break;
        case 'sale': escala = Math.max(0.05, 1 - f); blanco = f; break;
        case 'cae': y2 = Math.round(f * 64); ventana = { pant, s }; break;
        case 'golpe': invisible ||= Math.floor(f * 5) % 2 === 0 && f < 1; break;
        case 'forma': blanco = Math.sin(f * Math.PI); break;
        case 'ataca': x2 = Math.round(Math.sin(f * Math.PI) * 8 * (pant & 1 ? 1 : -1)); break;
        default:
      }
      poner(s, 'Sprite', 'x2', x2);
      poner(s, 'Sprite', 'y2', y2);
      poner(s, 'Sprite', 'invisible', invisible ? 1 : 0);
      // tamaño: con la matriz afín del sprite, como hacen las animaciones (PrepareBattlerSpriteForRotScale)
      if (escala !== 1) {
        fn('PrepareBattlerSpriteForRotScale')(id, 0);
        const v = Math.round(ESCALA_NORMAL / escala);
        fn('SetSpriteRotScale')(id, v, v, 0);
        fn('SetBattlerSpriteYOffsetFromYScale')(id);
      } else if (p.leer(s, 'OamData', 'affineMode') === 3) {
        fn('ResetSpriteRotScale')(id);
        poner(s, 'Sprite', 'y2', y2);
      }
      // destello blanco con la paleta del Pokémon (como BlendPalette en las animaciones)
      const pal = 0x100 + p.leer(s, 'OamData', 'paletteNum') * 16;
      const coef = Math.round(blanco * 16);
      if (coef !== (this.blancoPrevio[pant] ?? 0)) fn('BlendPalette')(pal, 16, coef, RGB_BLANCO);
      this.blancoPrevio[pant] = coef;
    }
    // al caer, lo que baja del suelo no se ve: la ventana 0 tapa los sprites debajo de esa línea.
    // Se quita un cuadro después de terminar, porque los registros cambian ya y el OAM un cuadro más tarde.
    const reg = fn('SetGpuReg');
    if (ventana) this.ventanaQueda = 1;
    else if (this.ventanaQueda > 0) { this.ventanaQueda--; return; }
    if (ventana) {
      const x = p.leer(ventana.s, 'Sprite', 'x'), y = p.leer(ventana.s, 'Sprite', 'y');
      const suelo = Math.min(ALTO, y + 32);
      n.$w16(sim('gBattle_WIN0H'), (Math.max(0, x - 40) << 8) | Math.min(ANCHO, x + 40));
      n.$w16(sim('gBattle_WIN0V'), (suelo << 8) | ALTO);
      reg(REG.WININ, (WIN_TODO << 8) | WIN_SIN_OBJ);
      reg(REG.WINOUT, (WIN_TODO << 8) | WIN_TODO);
      reg(REG.DISPCNT, fn('GetGpuReg')(REG.DISPCNT) | DISPCNT_WIN0);
      this.conVentana = true;
    } else if (this.conVentana) {
      n.$w16(sim('gBattle_WIN0H'), 0);
      n.$w16(sim('gBattle_WIN0V'), 0);
      reg(REG.WININ, (WIN_TODO << 8) | WIN_TODO);
      reg(REG.DISPCNT, fn('GetGpuReg')(REG.DISPCNT) & ~DISPCNT_WIN0);
      this.conVentana = false;
    }
  }

  // Dibuja el último cuadro en el contexto 2D de la ventana de combate
  pintar(g) {
    this.g.putImageData(this.imagen, 0, 0);
    g.drawImage(this.lienzo, 0, 0);
  }
}
