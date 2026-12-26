// Música y efectos de sonido de la ROM (motor de sonido MP2K, el de casi todos los juegos de GBA).
// Convierte cada canción en una lista de eventos por pista (notas, volumen, tempo...) y saca
// los instrumentos y las muestras de audio que usa. El sonido lo genera publico/audio/mp2k.js.
const B = 0x08000000;

// Duraciones en ticks de las esperas (0x80-0xB0) y notas (0xD0-0xFF) del formato MP2K
export const RELOJ = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24,
  28, 30, 32, 36, 40, 42, 44, 48, 52, 54, 56, 60, 64, 66, 68, 72, 76, 78, 80, 84, 88, 90, 92, 96];

// Códigos de evento (los mismos que entiende mp2k.js)
export const EV = {
  NOTA: 0, FIN_NOTA: 1, VOZ: 2, VOL: 3, PAN: 4, BEND: 5, BENDR: 6, LFOS: 7, LFODL: 8, MOD: 9, MODT: 10,
  TUNE: 11, TEMPO: 12, KEYSH: 13, ECO_VOL: 14, ECO_LARGO: 15, PRIO: 16,
};

// Modo de sonido que el juego le pasa a m4aSoundMode al arrancar (en m4aSoundInit):
// bits 8-11 voces de muestras, 12-15 volumen maestro, 16-19 frecuencia del mezclador, 20-23 bits del DAC.
// Esmeralda usa 0x0094C500 (5 voces); Quetzal, 0x0094CC00 (12 voces). Todos a 13379 Hz.
export const FRECUENCIAS_MEZCLA = [5734, 7884, 10512, 13379, 15768, 18157, 21024, 26758, 31536, 36314, 40137, 42048];
export const MODO_ESMERALDA = { hz: 13379, canales: 5, volumen: 12 };
const leerModo = (v) => ({ hz: FRECUENCIAS_MEZCLA[((v >> 16) & 15) - 1], canales: (v >> 8) & 15, volumen: (v >> 12) & 15 });

// m4aSoundInit hace: ldr r0,=gCgbChans / bl MPlayExtender / ldr r0,=MODO / bl m4aSoundMode. Se busca ese par
// de llamadas seguidas con un literal que tenga forma de modo (DAC de 8 bits, sin eco, 1-12 voces).
export function buscarModoSonido(rom) {
  const b = rom.b, u16 = (o) => b[o] | (b[o + 1] << 8);
  const literal = (pc) => { const i = u16(pc); return (i & 0xFF00) === 0x4800 ? ((pc + 4) & ~3) + (i & 0xFF) * 4 : -1; };
  const esBl = (pc) => (u16(pc) & 0xF800) === 0xF000 && (u16(pc + 2) & 0xF800) === 0xF800;
  const hallados = new Set();
  for (let pc = 0; pc + 12 <= rom.n; pc += 2) {
    if (!esBl(pc + 2) || !esBl(pc + 8)) continue;
    const a = literal(pc), m = literal(pc + 6);
    if (a < 0 || m < 0 || m + 4 > rom.n || a + 4 > rom.n || (rom.u32(a) >>> 24) !== 3) continue; // gCgbChans está en la IWRAM
    const v = rom.u32(m);
    const f = (v >> 16) & 15, c = (v >> 8) & 15;
    if ((v & 0xFF0000FF) !== 0 || ((v >> 20) & 15) !== 9 || f < 1 || f > 12 || c < 1 || c > 12 || !((v >> 12) & 15)) continue;
    hallados.add(v);
  }
  return hallados.size === 1 ? leerModo([...hallados][0]) : MODO_ESMERALDA;
}

const MAX_PASOS = 200000;
const MAX_TICKS = 24 * 4 * 600; // 600 compases

function esCabecera(rom, p) {
  if (!rom.esPtr(p) || (p & 3) || p - B + 8 > rom.n) return false;
  const o = p - B, n = rom.b[o];
  if (n > 16) return false;
  if (n === 0) return true;
  if (!rom.esPtr(rom.u32(o + 4))) return false;
  for (let i = 0; i < n; i++) if (!rom.esPtr(rom.u32(o + 8 + 4 * i))) return false;
  return true;
}

// Tabla de canciones: entradas { cabecera*, u16 reproductor, u16 reproductor } (reproductor 0-3).
// Se toleran huecos de hasta 2 entradas raras.
export function buscarTablaCanciones(rom) {
  const ok = (o) => esCabecera(rom, rom.u32(o)) && rom.u16(o + 4) < 8 && rom.u16(o + 6) < 8;
  let mejor = null;
  for (let o = 0; o + 8 <= rom.n; o += 4) {
    if (!ok(o)) continue;
    let k = 0, ultimo = 0, huecos = 0;
    while (o + k * 8 + 8 <= rom.n) {
      if (ok(o + k * 8)) { ultimo = k; huecos = 0; } else if (++huecos > 2) break;
      k++;
    }
    if (!mejor || ultimo + 1 > mejor.n) mejor = { o, n: ultimo + 1 };
    o += ultimo * 8;
  }
  if (!mejor || mejor.n < 100) throw new Error('no encontré la tabla de canciones');
  return mejor;
}

// Simula una pista y devuelve sus eventos [tick, código, a, b, c] y su bucle [tickInicio, tickFin, índice].
function leerPista(rom, inicio) {
  const b = rom.b;
  let pc = inicio, tick = 0, corriendo = 0, nota = 60, vel = 127;
  const ev = [], visto = new Map(), pila = [], repeticiones = new Map();
  let bucle = null;
  const ptr = () => {
    const p = rom.u32(pc);
    pc += 4;
    if (!rom.esPtr(p)) throw new Error('puntero inválido');
    return p - B;
  };
  const opcional = () => (b[pc] < 0x80 ? b[pc++] : null);

  for (let pasos = 0; pasos < MAX_PASOS && tick < MAX_TICKS && pc < rom.n; pasos++) {
    if (!pila.length && !visto.has(pc)) visto.set(pc, { tick, i: ev.length });
    let c = b[pc];
    if (c >= 0x80) {
      pc++;
      if (c >= 0xBD) corriendo = c;
    } else {
      if (!corriendo) break;
      c = corriendo; // "running status": se repite el último comando con este argumento
    }
    if (c <= 0xB0) { tick += RELOJ[c - 0x80]; continue; }
    if (c >= 0xCF) { // 0xCF TIE (nota sostenida), 0xD0-0xFF notas con duración
      let largo = c === 0xCF ? 0 : RELOJ[c - 0xCF];
      const k = opcional();
      if (k !== null) {
        nota = k;
        const v = opcional();
        if (v !== null) {
          vel = v;
          if (c !== 0xCF) { const extra = opcional(); if (extra !== null) largo += extra; }
        }
      }
      ev.push([tick, EV.NOTA, nota, vel, largo]);
      continue;
    }
    switch (c) {
      case 0xB1: return { ev, bucle: null }; // FINE
      case 0xB2: { // GOTO
        const destino = ptr();
        if (!pila.length && visto.has(destino)) {
          const v = visto.get(destino);
          bucle = [v.tick, tick, v.i];
          return { ev, bucle };
        }
        pc = destino;
        break;
      }
      case 0xB3: { // PATT (llamar a un patrón)
        const destino = ptr();
        if (pila.length >= 4) return { ev, bucle: null };
        pila.push(pc);
        pc = destino;
        break;
      }
      case 0xB4: if (pila.length) pc = pila.pop(); break; // PEND
      case 0xB5: { // REPT veces destino
        const veces = b[pc++], aqui = pc;
        const destino = ptr();
        const hechas = (repeticiones.get(aqui) || 0) + 1;
        if (veces === 0 || hechas < veces) { repeticiones.set(aqui, hechas); pc = destino; } else repeticiones.delete(aqui);
        break;
      }
      case 0xB9: pc += 3; break; // MEMACC
      case 0xBA: ev.push([tick, EV.PRIO, b[pc++]]); break; // prioridad de la pista para quedarse con las voces
      case 0xBB: ev.push([tick, EV.TEMPO, b[pc++] * 2]); break;
      case 0xBC: ev.push([tick, EV.KEYSH, (b[pc++] << 24) >> 24]); break;
      case 0xBD: ev.push([tick, EV.VOZ, b[pc++]]); break;
      case 0xBE: ev.push([tick, EV.VOL, b[pc++]]); break;
      case 0xBF: ev.push([tick, EV.PAN, b[pc++] - 64]); break;
      case 0xC0: ev.push([tick, EV.BEND, b[pc++] - 64]); break;
      case 0xC1: ev.push([tick, EV.BENDR, b[pc++]]); break;
      case 0xC2: ev.push([tick, EV.LFOS, b[pc++]]); break;
      case 0xC3: ev.push([tick, EV.LFODL, b[pc++]]); break;
      case 0xC4: ev.push([tick, EV.MOD, b[pc++]]); break;
      case 0xC5: ev.push([tick, EV.MODT, b[pc++]]); break;
      case 0xC8: ev.push([tick, EV.TUNE, b[pc++] - 64]); break;
      case 0xCD: { // XCMD (gXcmdTable del MP2K): el eco al soltar una nota (xIECV volumen, xIECL cuadros); lo demás se salta
        const sub = b[pc++];
        if (sub === 0x08) ev.push([tick, EV.ECO_VOL, b[pc++]]);
        else if (sub === 0x09) ev.push([tick, EV.ECO_LARGO, b[pc++]]);
        else pc += sub === 0x01 || sub === 0x0D ? 4 : sub === 0x0C ? 2 : 1; // xWAVE y 0x0D llevan un puntero
        break;
      }
      case 0xCE: { // EOT: suelta una nota sostenida
        const k = opcional();
        if (k !== null) nota = k;
        ev.push([tick, EV.FIN_NOTA, nota]);
        break;
      }
      default:
        if (c >= 0xC6 && c <= 0xCC) { pc++; break; } // comandos sin uso: 1 argumento
        return { ev, bucle: null }; // desconocido: se corta la pista
    }
  }
  return { ev, bucle };
}

// Muestras comprimidas (DPCM de pokeemerald-expansion): bloques de 33 bytes -> 64 muestras.
// El primer byte es la muestra inicial; luego cada nibble suma un salto de esta tabla.
const SALTOS = [0, 1, 4, 9, 16, 25, 36, 49, -64, -49, -36, -25, -16, -9, -4, -1];
function descomprimirDpcm(b, o, n) {
  const out = Buffer.alloc(n);
  let i = o, j = 0;
  while (j < n && i < b.length) {
    let base = (b[i++] << 24) >> 24;
    out[j++] = base & 255;
    if (j >= n) break;
    base = (base + SALTOS[b[i++] & 15]) << 24 >> 24;
    out[j++] = base & 255;
    for (let k = 0; k < 31 && j < n; k++) {
      const v = b[i++];
      base = (base + SALTOS[v >> 4]) << 24 >> 24;
      out[j++] = base & 255;
      if (j >= n) break;
      base = (base + SALTOS[v & 15]) << 24 >> 24;
      out[j++] = base & 255;
    }
  }
  return out;
}

// Lee una muestra (cabecera WaveData de 16 bytes) y devuelve su audio PCM de 8 bits con signo
export function leerMuestra(rom, o) {
  if (o < 0 || o + 16 > rom.n) return null;
  const tipo = rom.u16(o), estado = rom.u16(o + 2), frec = rom.u32(o + 4), bucle = rom.u32(o + 8), tam = rom.u32(o + 12);
  if (tam <= 0 || tam > 0x200000 || (tipo !== 0 && tipo !== 1)) return null;
  const pcm = tipo === 1 ? descomprimirDpcm(rom.b, o + 16, tam) : (o + 16 + tam <= rom.n ? Buffer.from(rom.b.subarray(o + 16, o + 16 + tam)) : null);
  if (!pcm) return null;
  return { pcm, hz: frec / 1024, bucle: estado & 0x4000 && bucle < tam ? bucle : null };
}

// Banco de muestras (audio PCM de 8 bits con signo), compartido por todas las canciones.
export class Banco {
  constructor() {
    this.porDireccion = new Map();
    this.trozos = [];
    this.largo = 0;
    this.lista = [];
  }

  agregar(rom, o) {
    if (this.porDireccion.has(o)) return this.porDireccion.get(o);
    let m = null;
    const muestra = leerMuestra(rom, o);
    if (muestra) {
      m = { id: this.lista.length, inicio: this.largo, largo: muestra.pcm.length, hz: muestra.hz, bucle: muestra.bucle };
      this.trozos.push(muestra.pcm);
      this.largo += muestra.pcm.length;
      this.lista.push(m);
    }
    this.porDireccion.set(o, m);
    return m;
  }

  binario() { return Buffer.concat(this.trozos); }
}

// Un instrumento (12 bytes) del "voicegroup". `anidado` permite tambores y divisiones por tecla.
function leerTono(rom, o, banco, usadas, anidado) {
  if (o < 0 || o + 12 > rom.n) return null;
  const b = rom.b;
  const tipo = b[o], clave = b[o + 1], dato = rom.u32(o + 4);
  const env = [b[o + 8], b[o + 9], b[o + 10], b[o + 11]];
  if (tipo & 0xC0) {
    if (!anidado || !rom.esPtr(dato)) return null;
    const sub = dato - B;
    const subs = [], porDireccion = new Map(), mapa = [];
    let tabla = null;
    if (tipo & 0x40) { // división por tecla: cada tecla elige un instrumento de una tabla
      const pt = rom.u32(o + 8);
      if (!rom.esPtr(pt)) return null;
      tabla = pt - B;
    }
    for (let k = 0; k < 128; k++) {
      const indice = tabla === null ? k : b[tabla + k];
      const dir = sub + indice * 12;
      if (!porDireccion.has(dir)) {
        const t = leerTono(rom, dir, banco, usadas, false);
        if (t && tabla === null && b[dir + 3] & 0x80) t.pan = b[dir + 3] - 0xC0; // paneo propio del tambor
        porDireccion.set(dir, t ? subs.push(t) - 1 : -1);
      }
      mapa.push(porDireccion.get(dir));
    }
    return { t: tabla === null ? 'ritmo' : 'division', subs, mapa };
  }
  const cgb = tipo & 7;
  if (cgb === 0) {
    if (!rom.esPtr(dato)) return null;
    const m = banco.agregar(rom, dato - B);
    if (!m) return null;
    usadas.add(m.id);
    return { t: 'muestra', m: m.id, fija: Boolean(tipo & 8), inversa: Boolean(tipo & 0x10), clave, env };
  }
  // canales del Game Boy: hw = número de canal (1 y 2 cuadradas, 3 onda, 4 ruido). largo: el contador de duración
  // del hardware (0 = sin límite); barrido: el registro NR10 de la cuadrada 1 (sube o baja sola la nota)
  const largo = b[o + 2] || undefined, ps = b[o + 3];
  const barrido = cgb === 1 && !(ps & 0x80) && ps & 0x70 ? ps : undefined;
  if (cgb === 1 || cgb === 2) return { t: 'cuadrada', hw: cgb, ciclo: dato & 3, clave, env, largo, barrido };
  if (cgb === 3) {
    if (!rom.esPtr(dato)) return null;
    const w = dato - B, onda = [];
    for (let i = 0; i < 16; i++) onda.push(b[w + i] >> 4, b[w + i] & 15);
    return { t: 'onda', hw: 3, onda, clave, env, largo };
  }
  if (cgb === 4) return { t: 'ruido', hw: 4, corto: dato !== 0, clave, env, largo };
  return null;
}

export function leerCancion(rom, tabla, id, banco, modo = MODO_ESMERALDA) {
  if (id < 0 || id >= tabla.n) throw new Error(`no existe la canción ${id}`);
  const pc = rom.u32(tabla.o + id * 8);
  if (!esCabecera(rom, pc)) throw new Error(`la canción ${id} está dañada`);
  const o = pc - B;
  const nPistas = rom.b[o], reverb = rom.b[o + 3];
  const grupo = rom.u32(o + 4) - B;
  const pistas = [];
  for (let i = 0; i < nPistas; i++) {
    try { pistas.push(leerPista(rom, rom.u32(o + 8 + 4 * i) - B)); } catch { pistas.push({ ev: [], bucle: null }); }
  }
  const usadas = new Set();
  const instrumentos = {};
  for (const p of pistas) {
    for (const e of p.ev) {
      if (e[1] !== EV.VOZ || e[2] in instrumentos) continue;
      instrumentos[e[2]] = leerTono(rom, grupo + e[2] * 12, banco, usadas, true);
    }
  }
  const muestras = {};
  for (const idm of usadas) {
    const m = banco.lista[idm];
    muestras[idm] = { inicio: m.inicio, largo: m.largo, hz: m.hz, bucle: m.bucle };
  }
  return { id, reverb: reverb & 0x80 ? reverb & 0x7F : 0, modo, pistas, instrumentos, muestras };
}
