// Dibujo de pantalla del GBA (modos 0-2): fondos de texto y afines, sprites normales y afines,
// ventanas, mezclas (BLDCNT/BLDALPHA/BLDY), mosaico y los cambios por línea que hace el DMA de HBlank.
// Lee directamente la VRAM, la paleta, la OAM y los registros de la memoria de nucleo.js.

const ANCHO = 240, ALTO = 160;
const TAMS = [
  [[8, 8], [16, 16], [32, 32], [64, 64]],
  [[16, 8], [32, 8], [32, 16], [64, 32]],
  [[8, 16], [8, 32], [16, 32], [32, 64]],
];

export class PPU {
  constructor(nucleo) {
    this.n = nucleo;
    this.vram = nucleo.R[6].u8;
    this.pal = new Uint16Array(nucleo.R[5].u8.buffer);
    this.oamDv = nucleo.R[7].dv;
    this.io = nucleo.io.dv;
    this.salida = new Uint32Array(ANCHO * ALTO);
    this.capa = [0, 1, 2, 3].map(() => new Int32Array(ANCHO));
    this.objColor = new Int32Array(ANCHO);
    this.objPrio = new Uint8Array(ANCHO);
    this.objSemi = new Uint8Array(ANCHO);
    this.objVentana = new Uint8Array(ANCHO);
    this.afin = [{ x: 0, y: 0, rx: null, ry: null }, { x: 0, y: 0, rx: null, ry: null }];
    // tabla de color de 15 bits a RGBA
    this.rgba = new Uint32Array(32768);
    for (let c = 0; c < 32768; c++) {
      const r = c & 31, g = (c >> 5) & 31, b = (c >> 10) & 31;
      this.rgba[c] = (0xFF << 24) | (((b << 3) | (b >> 2)) << 16) | (((g << 3) | (g >> 2)) << 8) | ((r << 3) | (r >> 2));
    }
    this.alLinea = null; // función (y) que corre al terminar cada línea (interrupción de HBlank)
  }

  reg(o) { return this.io.getUint16(o, true); }

  // Dibuja un cuadro entero. Antes de cada línea se aplican los registros como estén (el DMA de HBlank los cambia).
  cuadro() {
    for (let k = 0; k < 2; k++) { this.afin[k].rx = null; }
    for (let y = 0; y < ALTO; y++) {
      this.io.setUint16(6, y, true); // VCOUNT
      this.linea(y);
      this.n.finDeLinea();
      if (this.alLinea) this.alLinea(y);
    }
    this.io.setUint16(6, ALTO, true);
  }

  linea(y) {
    const dispcnt = this.reg(0);
    const fila = y * ANCHO;
    if (dispcnt & 0x80) { this.salida.fill(0xFFFFFFFF, fila, fila + ANCHO); return; }
    const modo = dispcnt & 7;
    const mosaico = this.reg(0x4C);
    for (let bg = 0; bg < 4; bg++) {
      const c = this.capa[bg];
      c.fill(-1);
      if (!(dispcnt & (0x100 << bg))) continue;
      if (modo === 0 || (modo === 1 && bg < 2)) this.bgTexto(bg, y, c, mosaico);
      else if ((modo === 1 && bg === 2) || (modo === 2 && bg >= 2)) this.bgAfin(bg, y, c, mosaico);
    }
    // registros de referencia de los fondos afines: avanzan cada línea
    for (let k = 0; k < 2; k++) {
      const b = 0x20 + k * 0x10;
      const rx = this.io.getInt32(b + 8, true), ry = this.io.getInt32(b + 12, true);
      const a = this.afin[k];
      if (a.rx !== rx || a.ry !== ry) { a.rx = rx; a.ry = ry; a.x = (rx << 4) >> 4; a.y = (ry << 4) >> 4; }
    }
    this.objColor.fill(-1);
    this.objVentana.fill(0);
    if (dispcnt & 0x1000) this.sprites(y, dispcnt, mosaico);
    for (let k = 0; k < 2; k++) {
      const b = 0x20 + k * 0x10;
      this.afin[k].x += this.io.getInt16(b + 2, true);
      this.afin[k].y += this.io.getInt16(b + 6, true);
    }
    this.componer(y, dispcnt);
  }

  bgTexto(bg, y, c, mosaico) {
    const cnt = this.reg(8 + bg * 2);
    const base = ((cnt >> 2) & 3) * 0x4000;
    const pantalla = ((cnt >> 8) & 0x1F) * 0x800;
    const t = cnt >> 14;
    const w = t & 1 ? 512 : 256, h = t & 2 ? 512 : 256;
    const hofs = this.reg(0x10 + bg * 4) & 0x1FF, vofs = this.reg(0x12 + bg * 4) & 0x1FF;
    let yl = y;
    if (cnt & 0x40) { const mv = ((mosaico >> 4) & 15) + 1; yl -= yl % mv; }
    const yy = (yl + vofs) & (h - 1);
    const mh = cnt & 0x40 ? (mosaico & 15) + 1 : 1;
    const ocho = cnt & 0x80;
    const vram = this.vram, pal = this.pal;
    for (let x = 0; x < ANCHO; x++) {
      const xm = mh > 1 ? x - (x % mh) : x;
      const xx = (xm + hofs) & (w - 1);
      let bloque = 0;
      if (t === 1) bloque = xx >> 8; else if (t === 2) bloque = yy >> 8; else if (t === 3) bloque = (xx >> 8) + (yy >> 8) * 2;
      const dir = pantalla + bloque * 0x800 + ((yy & 255) >> 3) * 64 + ((xx & 255) >> 3) * 2;
      const e = vram[dir] | (vram[dir + 1] << 8);
      let px = xx & 7, py = yy & 7;
      if (e & 0x400) px = 7 - px;
      if (e & 0x800) py = 7 - py;
      const tile = e & 0x3FF;
      let idx;
      if (ocho) {
        idx = vram[(base + tile * 64 + py * 8 + px) & 0x1FFFF];
        if (idx) c[x] = pal[idx] & 0x7FFF;
      } else {
        const b = vram[(base + tile * 32 + py * 4 + (px >> 1)) & 0x1FFFF];
        idx = px & 1 ? b >> 4 : b & 15;
        if (idx) c[x] = pal[(e >> 12) * 16 + idx] & 0x7FFF;
      }
    }
  }

  bgAfin(bg, y, c, mosaico) {
    const cnt = this.reg(8 + bg * 2);
    const base = ((cnt >> 2) & 3) * 0x4000;
    const pantalla = ((cnt >> 8) & 0x1F) * 0x800;
    const tam = 128 << (cnt >> 14);
    const envolver = cnt & 0x2000;
    const k = bg - 2, b = 0x20 + k * 0x10;
    const pa = this.io.getInt16(b, true), pc = this.io.getInt16(b + 4, true);
    let x0 = this.afin[k].x, y0 = this.afin[k].y;
    const mh = cnt & 0x40 ? (mosaico & 15) + 1 : 1;
    const vram = this.vram, pal = this.pal;
    for (let x = 0; x < ANCHO; x++) {
      const xm = mh > 1 ? x - (x % mh) : x;
      let tx = (x0 + pa * xm) >> 8, ty = (y0 + pc * xm) >> 8;
      if (envolver) { tx &= tam - 1; ty &= tam - 1; } else if (tx < 0 || ty < 0 || tx >= tam || ty >= tam) continue;
      const tile = vram[pantalla + (ty >> 3) * (tam >> 3) + (tx >> 3)];
      const idx = vram[(base + tile * 64 + (ty & 7) * 8 + (tx & 7)) & 0x1FFFF];
      if (idx) c[x] = pal[idx] & 0x7FFF;
    }
  }

  sprites(y, dispcnt, mosaico) {
    const oam = this.oamDv, vram = this.vram, pal = this.pal;
    const unaD = dispcnt & 0x40;
    const mh = (mosaico >> 8 & 15) + 1, mv = (mosaico >> 12 & 15) + 1;
    for (let i = 0; i < 128; i++) {
      const a0 = oam.getUint16(i * 8, true), a1 = oam.getUint16(i * 8 + 2, true), a2 = oam.getUint16(i * 8 + 4, true);
      const afin = a0 & 0x100;
      if (!afin && (a0 & 0x200)) continue;
      const forma = a0 >> 14, tam = a1 >> 14;
      if (forma === 3) continue;
      const [w, h] = TAMS[forma][tam];
      const doble = afin && (a0 & 0x200);
      const bw = doble ? w * 2 : w, bh = doble ? h * 2 : h;
      let oy = a0 & 255;
      if (oy + bh > 256) oy -= 256;
      let ly = y - oy;
      if (ly < 0 || ly >= bh) continue;
      let ox = a1 & 511;
      if (ox >= 256) ox -= 512;
      const modo = (a0 >> 10) & 3;
      if (modo === 3) continue;
      const ocho = a0 & 0x2000;
      const prio = (a2 >> 10) & 3;
      const tile0 = a2 & 0x3FF;
      const paleta = 256 + (a2 >> 12) * 16;
      const mos = a0 & 0x1000;
      if (mos) ly -= ly % mv;
      let pa = 256, pb = 0, pc = 0, pd = 256;
      if (afin) {
        const m = ((a1 >> 9) & 31) * 32;
        pa = oam.getInt16(m + 6, true); pb = oam.getInt16(m + 14, true); pc = oam.getInt16(m + 22, true); pd = oam.getInt16(m + 30, true);
      }
      const hf = !afin && (a1 & 0x1000), vf = !afin && (a1 & 0x2000);
      const filaTiles = unaD ? (w >> 3) * (ocho ? 2 : 1) : 32;
      for (let px = 0; px < bw; px++) {
        const sx = ox + px;
        if (sx < 0 || sx >= ANCHO) continue;
        let tx, ty;
        const lx = mos ? px - (px % mh) : px;
        if (afin) {
          const dx = lx - (bw >> 1), dy = ly - (bh >> 1);
          tx = ((pa * dx + pb * dy) >> 8) + (w >> 1);
          ty = ((pc * dx + pd * dy) >> 8) + (h >> 1);
          if (tx < 0 || ty < 0 || tx >= w || ty >= h) continue;
        } else {
          tx = hf ? w - 1 - lx : lx;
          ty = vf ? h - 1 - ly : ly;
        }
        let idx, color;
        if (ocho) {
          const t = (tile0 & ~1) + (ty >> 3) * filaTiles + (tx >> 3) * 2;
          idx = vram[0x10000 + ((t * 32 + (ty & 7) * 8 + (tx & 7)) & 0x7FFF)];
          if (!idx) continue;
          color = pal[256 + idx];
        } else {
          const t = tile0 + (ty >> 3) * filaTiles + (tx >> 3);
          const b = vram[0x10000 + ((t * 32 + (ty & 7) * 4 + ((tx & 7) >> 1)) & 0x7FFF)];
          idx = tx & 1 ? b >> 4 : b & 15;
          if (!idx) continue;
          color = pal[paleta + idx];
        }
        if (modo === 2) { this.objVentana[sx] = 1; continue; }
        if (this.objColor[sx] < 0 || prio < this.objPrio[sx]) {
          this.objColor[sx] = color & 0x7FFF;
          this.objPrio[sx] = prio;
          this.objSemi[sx] = modo === 1 ? 1 : 0;
        }
      }
    }
  }

  componer(y, dispcnt) {
    const fila = y * ANCHO;
    const io = this.io;
    const prioBg = [0, 1, 2, 3].map((b) => this.reg(8 + b * 2) & 3);
    const bldcnt = this.reg(0x50), alpha = this.reg(0x52), bldy = this.reg(0x54);
    const eva = Math.min(16, alpha & 31), evb = Math.min(16, (alpha >> 8) & 31), evy = Math.min(16, bldy & 31);
    const efecto = (bldcnt >> 6) & 3;
    const v0 = dispcnt & 0x2000, v1 = dispcnt & 0x4000, vo = dispcnt & 0x8000;
    const hayVentanas = v0 || v1 || vo;
    const winin = this.reg(0x48), winout = this.reg(0x4A);
    const dentro = (x1, x2, v, lim) => (x1 <= x2 ? v >= x1 && v < x2 : v >= x1 || v < x2);
    let en0 = false, en1 = false, x01 = 0, x02 = 0, x11 = 0, x12 = 0;
    if (v0) {
      const h = io.getUint16(0x40, true), v = io.getUint16(0x44, true);
      x01 = h >> 8; x02 = Math.min(h & 255, ANCHO);
      en0 = dentro(v >> 8, Math.min(v & 255, ALTO), y);
      if ((h >> 8) > (h & 255) && (h & 255) > ANCHO) x02 = ANCHO;
    }
    if (v1) {
      const h = io.getUint16(0x42, true), v = io.getUint16(0x46, true);
      x11 = h >> 8; x12 = Math.min(h & 255, ANCHO);
      en1 = dentro(v >> 8, Math.min(v & 255, ALTO), y);
    }
    const fondo = this.pal[0] & 0x7FFF;
    const capas = this.capa;
    const rgba = this.rgba, salida = this.salida;
    for (let x = 0; x < ANCHO; x++) {
      let mask = 0x3F;
      if (hayVentanas) {
        if (en0 && dentro(x01, x02, x)) mask = winin & 0x3F;
        else if (en1 && dentro(x11, x12, x)) mask = (winin >> 8) & 0x3F;
        else if (vo && this.objVentana[x]) mask = (winout >> 8) & 0x3F;
        else mask = winout & 0x3F;
      }
      // las dos capas de más arriba
      let c1 = fondo, l1 = 5, p1 = 4, c2 = fondo, l2 = 5, p2 = 4;
      for (let p = 3; p >= 0; p--) {
        for (let b = 3; b >= 0; b--) {
          if (prioBg[b] !== p || !(mask & (1 << b))) continue;
          const c = capas[b][x];
          if (c < 0) continue;
          c2 = c1; l2 = l1; p2 = p1;
          c1 = c; l1 = b; p1 = p;
        }
      }
      // los sprites van encima de los fondos de su misma prioridad
      const oc = this.objColor[x];
      let semi = false;
      if (oc >= 0 && (mask & 0x10)) {
        const op = this.objPrio[x];
        if (op <= p1) { c2 = c1; l2 = l1; c1 = oc; l1 = 4; semi = this.objSemi[x] === 1; }
        else if (op <= p2) { c2 = oc; l2 = 4; }
      }
      let color = c1;
      if (mask & 0x20 || semi) {
        if (semi && (bldcnt & (0x100 << l2))) color = mezclar(c1, c2, eva, evb);
        else if (efecto === 1 && (bldcnt & (1 << l1)) && (bldcnt & (0x100 << l2))) color = mezclar(c1, c2, eva, evb);
        else if (efecto === 2 && (bldcnt & (1 << l1))) color = aclarar(c1, evy);
        else if (efecto === 3 && (bldcnt & (1 << l1))) color = oscurecer(c1, evy);
      }
      salida[fila + x] = rgba[color];
    }
  }
}

function mezclar(a, b, eva, evb) {
  const r = Math.min(31, ((a & 31) * eva + (b & 31) * evb) >> 4);
  const g = Math.min(31, (((a >> 5) & 31) * eva + ((b >> 5) & 31) * evb) >> 4);
  const bl = Math.min(31, (((a >> 10) & 31) * eva + ((b >> 10) & 31) * evb) >> 4);
  return r | (g << 5) | (bl << 10);
}
function aclarar(a, y) {
  const r = a & 31, g = (a >> 5) & 31, b = (a >> 10) & 31;
  return (r + (((31 - r) * y) >> 4)) | ((g + (((31 - g) * y) >> 4)) << 5) | ((b + (((31 - b) * y) >> 4)) << 10);
}
function oscurecer(a, y) {
  const r = a & 31, g = (a >> 5) & 31, b = (a >> 10) & 31;
  return (r - ((r * y) >> 4)) | ((g - ((g * y) >> 4)) << 5) | ((b - ((b * y) >> 4)) << 10);
}
