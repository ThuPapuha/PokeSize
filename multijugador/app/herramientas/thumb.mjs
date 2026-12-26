// Un intérprete pequeño de instrucciones Thumb (ARMv4T, las del GBA) para correr funciones cortas de la ROM sin
// emulador: lo usa herramientas/tilesAnim.mjs para saber qué anima cada tileset (el agua, las flores...) corriendo
// el código del juego que lo hace. No hay modo ARM, interrupciones ni tiempos: solo lo necesario para funciones
// de C compiladas (registros, banderas, memoria, saltos y llamadas). La ROM se lee en su lugar y nunca se escribe.
//
//   const cpu = new Thumb(rom);              // rom: Buffer/Uint8Array de la ROM completa
//   cpu.ganchos.set(dir, (cpu) => valor);    // una función de la ROM que no se corre: se llama a esto en su lugar
//   cpu.alLlamar = (destino, cpu) => true;   // para cualquier BL/BX: true = ya se atendió (no se corre)
//   const r0 = cpu.llamar(direccion, [r0, r1, r2, r3]);
const REGIONES = [
  [0x02000000, 0x40000], // EWRAM
  [0x03000000, 0x8000], // IWRAM
  [0x04000000, 0x400], // registros
  [0x05000000, 0x400], // paletas
  [0x06000000, 0x18000], // VRAM
  [0x07000000, 0x400], // OAM
];
const VUELTA = 0xFFFFFFF0; // la dirección de vuelta de llamar(): al llegar aquí terminó
const MAX_PASOS = 2_000_000;

export class Thumb {
  constructor(rom, { maxPasos = MAX_PASOS } = {}) {
    this.rom = rom;
    this.ram = REGIONES.map(([base, tam]) => ({ base, tam, b: new Uint8Array(tam) }));
    this.r = new Uint32Array(16);
    this.n = this.z = this.c = this.v = false;
    this.ganchos = new Map();
    this.alLlamar = null;
    this.alEscribir = null; // (dir, valor, bytes)
    this.maxPasos = maxPasos;
    this.r[13] = 0x03007E00; // la pila, como en el juego
  }

  // ---------------------------------------------------------------- memoria

  region(dir) {
    for (const m of this.ram) if (dir >= m.base && dir < m.base + m.tam) return m;
    return null;
  }

  leer(dir, bytes) {
    dir >>>= 0;
    if (dir >= 0x08000000 && dir < 0x0A000000) {
      const o = dir - 0x08000000;
      if (o + bytes > this.rom.length) return 0;
      let v = 0;
      for (let i = bytes - 1; i >= 0; i--) v = (v * 256) + this.rom[o + i];
      return v >>> 0;
    }
    const m = this.region(dir);
    if (!m) return 0;
    const o = dir - m.base;
    let v = 0;
    for (let i = bytes - 1; i >= 0; i--) v = (v * 256) + (m.b[o + i] ?? 0);
    return v >>> 0;
  }

  escribir(dir, valor, bytes) {
    dir >>>= 0;
    this.alEscribir?.(dir, valor >>> 0, bytes);
    const m = this.region(dir);
    if (!m) return; // la ROM y lo que no existe no se escriben
    const o = dir - m.base;
    for (let i = 0; i < bytes && o + i < m.tam; i++) m.b[o + i] = (valor >>> (8 * i)) & 0xFF;
  }

  u8(d) { return this.leer(d, 1); }
  u16(d) { return this.leer(d & ~1, 2); }
  u32(d) {
    const v = this.leer(d & ~3, 4), rot = (d & 3) * 8; // lectura desalineada: rota como el ARM7
    return rot ? ((v >>> rot) | (v << (32 - rot))) >>> 0 : v;
  }

  // ---------------------------------------------------------------- llamar

  // Corre la función Thumb en `dir` con esos argumentos hasta que vuelve. Devuelve r0.
  llamar(dir, args = []) {
    const guardados = [...this.r];
    for (let i = 0; i < 4; i++) this.r[i] = (args[i] ?? 0) >>> 0;
    this.r[14] = VUELTA | 1;
    this.r[15] = (dir & ~1) >>> 0;
    let pasos = 0;
    while (this.r[15] !== VUELTA) {
      if (++pasos > this.maxPasos) throw new Error(`no termina (${dir.toString(16)})`);
      this.paso();
    }
    const r0 = this.r[0];
    for (let i = 4; i < 16; i++) this.r[i] = guardados[i];
    return r0;
  }

  // Una llamada a `destino` (con BL o BX): un gancho, alLlamar o correrla de verdad
  saltarA(destino, conVuelta) {
    const d = destino >>> 0;
    if (d === (VUELTA | 1) || d === VUELTA) { this.r[15] = VUELTA; return; }
    if (conVuelta) {
      const g = this.ganchos.get(d & ~1);
      if (g || this.alLlamar?.(d, this)) {
        if (g) this.r[0] = g(this) >>> 0;
        this.r[15] = this.r[14] & ~1;
        return;
      }
    }
    if (!(d & 1) && conVuelta === false && d !== VUELTA) throw new Error(`salto a código ARM en ${d.toString(16)}`);
    this.r[15] = d & ~1;
  }

  // ---------------------------------------------------------------- banderas

  nz(v) { this.n = (v >>> 31) === 1; this.z = (v >>> 0) === 0; return v >>> 0; }
  suma(a, b, c = 0) {
    const r = (a >>> 0) + (b >>> 0) + c;
    const res = r >>> 0;
    this.c = r > 0xFFFFFFFF;
    this.v = ((~(a ^ b) & (a ^ res)) >>> 31) === 1;
    return this.nz(res);
  }
  resta(a, b, c = 1) { return this.suma(a, (~b) >>> 0, c); }

  cumple(cond) {
    switch (cond) {
      case 0: return this.z; case 1: return !this.z; case 2: return this.c; case 3: return !this.c;
      case 4: return this.n; case 5: return !this.n; case 6: return this.v; case 7: return !this.v;
      case 8: return this.c && !this.z; case 9: return !this.c || this.z;
      case 10: return this.n === this.v; case 11: return this.n !== this.v;
      case 12: return !this.z && this.n === this.v; case 13: return this.z || this.n !== this.v;
      default: return true;
    }
  }

  // ---------------------------------------------------------------- una instrucción

  paso() {
    const r = this.r, pc = r[15];
    const op = this.u16(pc);
    r[15] = pc + 2;
    const PC = pc + 4; // lo que lee una instrucción como PC
    const rd = op & 7, rs = (op >> 3) & 7;
    switch (op >> 13) {
      case 0: {
        if (((op >> 11) & 3) === 3) { // sumar o restar
          const inm = (op >> 10) & 1, sub = (op >> 9) & 1, rn = (op >> 6) & 7;
          const b = inm ? rn : r[rn];
          r[rd] = sub ? this.resta(r[rs], b) : this.suma(r[rs], b);
          return;
        }
        const tipo = (op >> 11) & 3, n = (op >> 6) & 31, v = r[rs];
        r[rd] = this.nz(this.desplazar(tipo, v, n, true));
        return;
      }
      case 1: { // mover, comparar, sumar o restar un inmediato
        const o = (op >> 11) & 3, d = (op >> 8) & 7, inm = op & 0xFF;
        if (o === 0) r[d] = this.nz(inm);
        else if (o === 1) this.resta(r[d], inm);
        else if (o === 2) r[d] = this.suma(r[d], inm);
        else r[d] = this.resta(r[d], inm);
        return;
      }
      case 2: {
        if ((op >> 10) === 0x10) return this.alu((op >> 6) & 15, rd, rs);
        if ((op >> 10) === 0x11) return this.altos(op);
        if ((op >> 11) === 9) { r[(op >> 8) & 7] = this.u32((PC & ~3) + (op & 0xFF) * 4); return; } // LDR rd, [PC, #]
        const ro = (op >> 6) & 7, dir = (r[rs] + r[ro]) >>> 0;
        if (op & 0x200) { // con signo / media palabra
          switch ((op >> 10) & 3) {
            case 0: this.escribir(dir, r[rd] & 0xFFFF, 2); return; // STRH
            case 1: r[rd] = (this.u8(dir) << 24) >> 24 >>> 0; return; // LDSB
            case 2: r[rd] = this.u16(dir); return; // LDRH
            default: r[rd] = (this.u16(dir) << 16) >> 16 >>> 0; return; // LDSH
          }
        }
        const l = (op >> 11) & 1, b = (op >> 10) & 1;
        if (l) r[rd] = b ? this.u8(dir) : this.u32(dir);
        else this.escribir(b ? dir : dir & ~3, b ? r[rd] & 0xFF : r[rd], b ? 1 : 4);
        return;
      }
      case 3: { // cargar o guardar con desplazamiento inmediato
        const b = (op >> 12) & 1, l = (op >> 11) & 1, off = (op >> 6) & 31;
        const dir = (r[rs] + (b ? off : off * 4)) >>> 0;
        if (l) r[rd] = b ? this.u8(dir) : this.u32(dir);
        else this.escribir(dir, b ? r[rd] & 0xFF : r[rd], b ? 1 : 4);
        return;
      }
      case 4: {
        if (!(op & 0x1000)) { // media palabra
          const dir = (r[rs] + ((op >> 6) & 31) * 2) >>> 0;
          if (op & 0x800) r[rd] = this.u16(dir); else this.escribir(dir, r[rd] & 0xFFFF, 2);
          return;
        }
        const d = (op >> 8) & 7, dir = (r[13] + (op & 0xFF) * 4) >>> 0; // relativo a SP
        if (op & 0x800) r[d] = this.u32(dir); else this.escribir(dir, r[d], 4);
        return;
      }
      case 5: {
        if (!(op & 0x1000)) { // ADD rd, PC/SP, #
          const d = (op >> 8) & 7;
          r[d] = ((op & 0x800 ? r[13] : PC & ~3) + (op & 0xFF) * 4) >>> 0;
          return;
        }
        if ((op & 0xFF00) === 0xB000) { // ADD SP, #±
          const v = (op & 0x7F) * 4;
          r[13] = (op & 0x80 ? r[13] - v : r[13] + v) >>> 0;
          return;
        }
        if ((op & 0xF600) === 0xB400) { // PUSH / POP
          const lista = op & 0xFF, extra = (op >> 8) & 1;
          if (op & 0x800) { // POP
            let sp = r[13];
            for (let i = 0; i < 8; i++) if (lista & (1 << i)) { r[i] = this.u32(sp); sp += 4; }
            if (extra) { const d = this.u32(sp); sp += 4; r[13] = sp >>> 0; this.saltarA(d, null); return; }
            r[13] = sp >>> 0;
          } else {
            const n = [...Array(8).keys()].filter((i) => lista & (1 << i)).length + extra;
            let sp = (r[13] - n * 4) >>> 0;
            r[13] = sp;
            for (let i = 0; i < 8; i++) if (lista & (1 << i)) { this.escribir(sp, r[i], 4); sp += 4; }
            if (extra) this.escribir(sp, r[14], 4);
          }
          return;
        }
        throw new Error(`instrucción ${op.toString(16)} en ${pc.toString(16)}`);
      }
      case 6: {
        if (!(op & 0x1000)) { // LDMIA / STMIA
          const b = (op >> 8) & 7, lista = op & 0xFF;
          let dir = r[b];
          for (let i = 0; i < 8; i++) {
            if (!(lista & (1 << i))) continue;
            if (op & 0x800) r[i] = this.u32(dir); else this.escribir(dir, r[i], 4);
            dir += 4;
          }
          if (!((op & 0x800) && (lista & (1 << b)))) r[b] = dir >>> 0;
          return;
        }
        const cond = (op >> 8) & 15;
        if (cond === 15) throw new Error(`SWI ${op & 0xFF} en ${pc.toString(16)}`);
        if (this.cumple(cond)) r[15] = (PC + (((op & 0xFF) << 24) >> 23)) >>> 0;
        return;
      }
      default: { // 7: B y BL
        if ((op >> 11) === 0x1C) { r[15] = (PC + (((op & 0x7FF) << 21) >> 20)) >>> 0; return; }
        if ((op >> 11) === 0x1E) { r[14] = (PC + (((op & 0x7FF) << 21) >> 9)) >>> 0; return; }
        if ((op >> 11) === 0x1F) {
          const destino = (r[14] + (op & 0x7FF) * 2) >>> 0;
          r[14] = (pc + 2) | 1;
          this.saltarA(destino | 1, true);
          return;
        }
        throw new Error(`instrucción ${op.toString(16)} en ${pc.toString(16)}`);
      }
    }
  }

  desplazar(tipo, v, n, inmediato) {
    v >>>= 0;
    if (tipo === 0) { // LSL
      if (n === 0) return v;
      if (n < 32) { this.c = ((v >>> (32 - n)) & 1) === 1; return (v << n) >>> 0; }
      this.c = n === 32 ? (v & 1) === 1 : false;
      return 0;
    }
    if (tipo === 1) { // LSR (inmediato 0 = 32)
      if (n === 0 && !inmediato) return v;
      const k = n === 0 ? 32 : n;
      if (k < 32) { this.c = ((v >>> (k - 1)) & 1) === 1; return v >>> k; }
      this.c = k === 32 ? (v >>> 31) === 1 : false;
      return 0;
    }
    if (tipo === 2) { // ASR (inmediato 0 = 32)
      if (n === 0 && !inmediato) return v;
      const k = n === 0 ? 32 : n;
      if (k < 32) { this.c = ((v >> (k - 1)) & 1) === 1; return (v >> k) >>> 0; }
      this.c = (v >>> 31) === 1;
      return this.c ? 0xFFFFFFFF : 0;
    }
    // ROR
    if (n === 0) return v;
    const k = n & 31;
    if (k === 0) { this.c = (v >>> 31) === 1; return v; }
    this.c = ((v >>> (k - 1)) & 1) === 1;
    return ((v >>> k) | (v << (32 - k))) >>> 0;
  }

  alu(o, d, s) {
    const r = this.r, a = r[d], b = r[s];
    switch (o) {
      case 0: r[d] = this.nz(a & b); return;
      case 1: r[d] = this.nz(a ^ b); return;
      case 2: r[d] = this.nz(this.desplazar(0, a, b & 0xFF, false)); return;
      case 3: r[d] = this.nz(this.desplazar(1, a, b & 0xFF, false)); return;
      case 4: r[d] = this.nz(this.desplazar(2, a, b & 0xFF, false)); return;
      case 5: r[d] = this.suma(a, b, this.c ? 1 : 0); return;
      case 6: r[d] = this.resta(a, b, this.c ? 1 : 0); return;
      case 7: r[d] = this.nz(this.desplazar(3, a, b & 0xFF, false)); return;
      case 8: this.nz(a & b); return;
      case 9: r[d] = this.resta(0, b); return;
      case 10: this.resta(a, b); return;
      case 11: this.suma(a, b); return;
      case 12: r[d] = this.nz(a | b); return;
      case 13: r[d] = this.nz(Math.imul(a, b)); return;
      case 14: r[d] = this.nz(a & ~b); return;
      default: r[d] = this.nz(~b); return;
    }
  }

  altos(op) {
    const r = this.r, o = (op >> 8) & 3;
    const d = (op & 7) | ((op >> 4) & 8), s = ((op >> 3) & 15);
    const val = (i) => (i === 15 ? (r[15] + 2) >>> 0 : r[i]); // r15 se lee como la instrucción + 4
    if (o === 0) { const v = (val(d) + val(s)) >>> 0; if (d === 15) r[15] = v & ~1; else r[d] = v; return; }
    if (o === 1) { this.resta(val(d), val(s)); return; }
    if (o === 2) { if (d === 15) r[15] = val(s) & ~1; else r[d] = val(s); return; }
    // BX
    const destino = val(s);
    if (s === 14) { this.saltarA(destino, null); return; }
    this.saltarA(destino, false);
  }
}
