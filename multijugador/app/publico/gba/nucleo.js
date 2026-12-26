// Memoria del GBA para el código traducido del juego (datos/anim/motor.js).
// Cada región es un arreglo de bytes; las direcciones son las del GBA (0x02000000 = EWRAM, 0x06000000 = VRAM...).
// Incluye los registros de E/S que importan aquí: el DMA (copias inmediatas y la de cada línea de pantalla).

const TAM = { 0x2: 0x40000, 0x3: 0x8000, 0x4: 0x400, 0x5: 0x400, 0x6: 0x20000, 0x7: 0x400, 0x8: 0x2000000, 0xB: 0x100000, 0xE: 0x200000 };
// 0xB: datos constantes del código traducido; 0xE: tablas de especies y movimientos con el formato nuevo, llenas a mano

// opciones.traza: Uint8Array de 32 MB; cada byte de la ROM que se lee queda en 1 (para armar datos/anim/rom.bin)
// opciones.rom: Uint8Array de 32 MB que se usa tal cual como ROM (sin copiarla); si no, la ROM empieza vacía
export function crearNucleo({ traza = null, rom: romDada = null } = {}) {
  const T = traza;
  const marcar = (a, n) => { const o = a & 0x1FFFFFF; T.fill(1, o, o + n); };
  const R = [];
  const nueva = (tam) => { const u8 = new Uint8Array(tam); return { u8, dv: new DataView(u8.buffer), m: tam - 1 }; };
  const nada = nueva(4); // direcciones que no existen: se lee 0 y lo escrito se pierde
  for (let i = 0; i < 256; i++) R.push(nada);
  for (const [k, t] of Object.entries(TAM)) R[Number(k)] = Number(k) === 8 && romDada?.length === t
    ? { u8: romDada, dv: new DataView(romDada.buffer, romDada.byteOffset, t), m: t - 1 }
    : nueva(t);
  R[0x9] = R[0x8]; // la ROM ocupa 0x08000000-0x09FFFFFF
  const io = R[4], rom = R[8];
  const fueraDeRango = { lecturas: 0, escrituras: 0 };

  // ---- E/S: DMA
  const hblank = []; // canales con temporización de HBlank activos
  function dma(canal, cuandoHBlank) {
    const b = 0xB0 + canal * 12;
    const ctrl = io.dv.getUint16(b + 10, true);
    if (!(ctrl & 0x8000)) return;
    const tiempo = (ctrl >> 12) & 3;
    const ch = { canal, ctrl, src: io.dv.getUint32(b, true), dst: io.dv.getUint32(b + 4, true), cuenta: io.dv.getUint16(b + 8, true) || (canal === 3 ? 0x10000 : 0x4000), dst0: io.dv.getUint32(b + 4, true) };
    if (tiempo === 0 && !cuandoHBlank) { transferir(ch); io.dv.setUint16(b + 10, ctrl & 0x7FFF, true); return; }
    if (tiempo === 2) { const i = hblank.findIndex((h) => h.canal === canal); if (i >= 0) hblank.splice(i, 1); hblank.push(ch); }
    if (tiempo === 1) { const i = hblank.findIndex((h) => h.canal === canal); if (i >= 0) hblank.splice(i, 1); ch.vblank = true; hblank.push(ch); }
  }
  function transferir(ch, unidades = ch.cuenta) {
    const t32 = ch.ctrl & 0x400, paso = t32 ? 4 : 2;
    const dCtl = (ch.ctrl >> 5) & 3, sCtl = (ch.ctrl >> 7) & 3;
    for (let i = 0; i < unidades; i++) {
      if (t32) w32(ch.dst, r32(ch.src)); else w16(ch.dst, r16(ch.src));
      ch.src = (ch.src + (sCtl === 0 ? paso : sCtl === 1 ? -paso : 0)) >>> 0;
      ch.dst = (ch.dst + (dCtl === 0 || dCtl === 3 ? paso : dCtl === 1 ? -paso : 0)) >>> 0;
    }
  }
  // Una línea de pantalla terminada: corren los DMA de HBlank
  function finDeLinea() {
    for (const ch of hblank) {
      if (ch.vblank) continue;
      transferir(ch, ch.cuenta);
      if ((ch.ctrl >> 5 & 3) === 3) ch.dst = ch.dst0;
      if (!(ch.ctrl & 0x200)) ch.muerto = true;
    }
    for (let i = hblank.length - 1; i >= 0; i--) if (hblank[i].muerto) { io.dv.setUint16(0xB0 + hblank[i].canal * 12 + 10, hblank[i].ctrl & 0x7FFF, true); hblank.splice(i, 1); }
  }
  function enVBlank() {
    for (const ch of hblank) if (ch.vblank) { transferir(ch, ch.cuenta); if ((ch.ctrl >> 5 & 3) === 3) ch.dst = ch.dst0; }
  }
  function escribioIO(off, tam) {
    // ¿tocó el control de algún DMA?
    for (let c = 0; c < 4; c++) {
      const cnt = 0xB0 + c * 12 + 10;
      if (off <= cnt + 1 && off + tam > cnt) {
        const ctrl = io.dv.getUint16(cnt, true);
        if (!(ctrl & 0x8000)) { const i = hblank.findIndex((h) => h.canal === c); if (i >= 0) hblank.splice(i, 1); } else dma(c, false);
      }
    }
  }

  // ---- acceso
  function r8(a) { const r = R[a >>> 24]; if (T !== null && (a >>> 25) === 4) marcar(a, 1); return r.u8[a & r.m]; }
  function r8s(a) { const r = R[a >>> 24]; if (T !== null && (a >>> 25) === 4) marcar(a, 1); return (r.u8[a & r.m] << 24) >> 24; }
  function r16(a) { const r = R[a >>> 24]; if (T !== null && (a >>> 25) === 4) marcar(a & ~1, 2); return r.dv.getUint16(a & r.m & ~1, true); }
  function r16s(a) { const r = R[a >>> 24]; if (T !== null && (a >>> 25) === 4) marcar(a & ~1, 2); return r.dv.getInt16(a & r.m & ~1, true); }
  function r32(a) { const r = R[a >>> 24]; if (T !== null && (a >>> 25) === 4) marcar(a & ~3, 4); return r.dv.getUint32(a & r.m & ~3, true); }
  function r32s(a) { const r = R[a >>> 24]; if (T !== null && (a >>> 25) === 4) marcar(a & ~3, 4); return r.dv.getInt32(a & r.m & ~3, true); }
  function rf(a) { const r = R[a >>> 24]; return r.dv.getFloat32(a & r.m & ~3, true); }
  function w8(a, v) {
    const k = a >>> 24, r = R[k];
    if (k === 8 || k === 9) return v & 255;
    if (r === nada) fueraDeRango.escrituras++;
    r.u8[a & r.m] = v;
    if (k === 4) escribioIO(a & 0x3FF, 1);
    return v & 255;
  }
  function w8s(a, v) { return (w8(a, v) << 24) >> 24; }
  function w16(a, v) {
    const k = a >>> 24, r = R[k];
    if (k === 8 || k === 9) return v & 65535;
    if (r === nada) fueraDeRango.escrituras++;
    r.dv.setUint16(a & r.m & ~1, v, true);
    if (k === 4) escribioIO(a & 0x3FE, 2);
    return v & 65535;
  }
  function w16s(a, v) { return (w16(a, v) << 16) >> 16; }
  function w32(a, v) {
    const k = a >>> 24, r = R[k];
    if (k === 8 || k === 9) return v >>> 0;
    if (r === nada) fueraDeRango.escrituras++;
    r.dv.setUint32(a & r.m & ~3, v, true);
    if (k === 4) escribioIO(a & 0x3FC, 4);
    return v >>> 0;
  }
  function w32s(a, v) { return w32(a, v) | 0; }
  function wf(a, v) { const r = R[a >>> 24]; r.dv.setFloat32(a & r.m & ~3, v, true); return v; }
  // campo de bits: unidad en bytes, bit inicial, ancho
  function wb(a, unidad, bit, bits, v, con) {
    const masc = bits >= 32 ? 0xFFFFFFFF : ((1 << bits) - 1) >>> 0;
    if (unidad === 1) { const cur = r8(a); w8(a, (cur & ~(masc << bit)) | ((v & masc) << bit)); }
    else if (unidad === 2) { const cur = r16(a); w16(a, (cur & ~(masc << bit)) | ((v & masc) << bit)); }
    else { const cur = r32(a); w32(a, ((cur & ~((masc << bit) >>> 0)) | (((v & masc) << bit) >>> 0)) >>> 0); }
    const x = v & masc;
    return con && bits < 32 ? (x << (32 - bits)) >> (32 - bits) : x;
  }
  // copias rápidas cuando ambos lados son memoria normal
  function plano(a, n) { const k = a >>> 24; const r = R[k]; return k !== 4 && r !== nada && (a & r.m) + n <= r.u8.length ? r : null; }
  function copiar(dst, src, n) {
    const rd = plano(dst, n), rs = plano(src, n);
    if (rd && rs && !(dst >>> 24 === 8 || dst >>> 24 === 9)) {
      const d = dst & rd.m, s = src & rs.m;
      if (T !== null && (src >>> 25) === 4) marcar(src, n);
      if (rd === rs) rd.u8.copyWithin(d, s, s + n); else rd.u8.set(rs.u8.subarray(s, s + n), d);
    } else for (let i = 0; i < n; i++) w8(dst + i, r8(src + i));
    return dst;
  }
  function llenar(dst, v, n) {
    const rd = plano(dst, n);
    if (rd && !(dst >>> 24 === 8 || dst >>> 24 === 9)) rd.u8.fill(v & 255, dst & rd.m, (dst & rd.m) + n);
    else for (let i = 0; i < n; i++) w8(dst + i, v);
    return dst;
  }

  // ---- pila para los locales a los que se les toma la dirección
  const PILA_TOPE = 0x03007E00;
  let sp = PILA_TOPE;
  function pila(n) { sp -= n; if (sp < 0x03004000) throw new Error('pila desbordada'); R[3].u8.fill(0, sp & 0x7FFF, (sp & 0x7FFF) + n); return sp; }
  function suelta(n) { sp += n; }

  // ---- funciones por dirección (punteros a función guardados en memoria o en la ROM)
  const funciones = new Map();
  function F(a) {
    const f = funciones.get((a & ~1) >>> 0);
    if (!f) throw new Error(`no hay función en 0x${(a >>> 0).toString(16)}`);
    return f;
  }
  function registrar(dir, fn) { funciones.set((dir & ~1) >>> 0, fn); }
  function fallo(m) { throw new Error(m); }

  return {
    R, io, rom, fueraDeRango, funciones, registrar, finDeLinea, enVBlank, hblank,
    reiniciarPila() { sp = PILA_TOPE; },
    // lo que usa el código traducido
    $r8: r8, $r8s: r8s, $r16: r16, $r16s: r16s, $r32: r32, $r32s: r32s, $rf: rf,
    $w8: w8, $w8s: w8s, $w16: w16, $w16s: w16s, $w32: w32, $w32s: w32s, $wf: wf, $wb: wb,
    $copiar: copiar, $llenar: llenar, $F: F, $G: {}, $pila: pila, $suelta: suelta, $fallo: fallo,
  };
}

// Base64 → bytes (navegador y Node)
export function deBase64(b64) {
  if (typeof atob === 'function') {
    const s = atob(b64);
    const b = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
    return b;
  }
  return new Uint8Array(Buffer.from(b64, 'base64'));
}
