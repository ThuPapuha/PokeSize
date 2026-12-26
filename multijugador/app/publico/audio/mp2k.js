// Sintetizador de canciones MP2K (el motor de sonido de los juegos de GBA), en JavaScript puro.
// Lo usan el navegador (dentro de un Web Worker) y las herramientas de Node para probar.
// Imita al motor original (m4a, el de pokeemerald) con su misma aritmética entera:
//  - secuenciador a 59,73 cuadros por segundo, tempo en ticks, vibrato (LFO) por tick;
//  - mezclador de muestras a su propia frecuencia (13379 Hz), con interpolación lineal, que las "fijas"
//    tocan una muestra por paso, y con su eco: lo que sonó hace 6 y 7 cuadros, sumado en mono;
//  - límite de voces del modo de sonido del juego (Quetzal: 12) con las prioridades del original;
//  - los 4 canales del Game Boy (2 cuadradas, onda programable y ruido) con los valores de sus registros:
//    volumen de 0 a 15 por pasos, paneo duro, la onda una octava abajo de la cuadrada, tabla de ruido;
//  - el "eco" de las notas (xIECV/xIECL): al soltarse, se quedan sonando bajito unos cuadros.
// El sonido de las muestras sale a la frecuencia del mezclador (cada valor se repite), como en la consola.

export const CUADROS_POR_SEGUNDO = 59.7275;
const MODO_ESMERALDA = { hz: 13379, canales: 5, volumen: 12 };
const FRECUENCIAS = [5734, 7884, 10512, 13379, 15768, 18157, 21024, 26758, 31536, 36314, 40137, 42048];
const POR_CUADRO = [96, 132, 176, 224, 264, 304, 352, 448, 528, 608, 672, 704]; // muestras del mezclador por cuadro
const BUFER_DMA = 1584; // PCM_DMA_BUF_SIZE: el búfer da la vuelta cada 7 cuadros a 13379 Hz (de ahí el eco)
const GANANCIA = 0.7; // volumen final (la salida del GBA va de -512 a 511)

const EV = {
  NOTA: 0, FIN_NOTA: 1, VOZ: 2, VOL: 3, PAN: 4, BEND: 5, BENDR: 6, LFOS: 7, LFODL: 8, MOD: 9, MODT: 10,
  TUNE: 11, TEMPO: 12, KEYSH: 13, ECO_VOL: 14, ECO_LARGO: 15, PRIO: 16,
};
const CICLOS = [0.125, 0.25, 0.5, 0.75];
// gCgbFreqTable y gNoiseTable del motor: altura de las cuadradas y la onda (registro de 11 bits) y del ruido (NR43)
const FREQ_GB = [-2004, -1891, -1785, -1685, -1591, -1501, -1417, -1337, -1262, -1192, -1125, -1062];
const RUIDO = [
  0xD7, 0xD6, 0xD5, 0xD4, 0xC7, 0xC6, 0xC5, 0xC4, 0xB7, 0xB6, 0xB5, 0xB4, 0xA7, 0xA6, 0xA5, 0xA4,
  0x97, 0x96, 0x95, 0x94, 0x87, 0x86, 0x85, 0x84, 0x77, 0x76, 0x75, 0x74, 0x67, 0x66, 0x65, 0x64,
  0x57, 0x56, 0x55, 0x54, 0x47, 0x46, 0x45, 0x44, 0x37, 0x36, 0x35, 0x34, 0x27, 0x26, 0x25, 0x24,
  0x17, 0x16, 0x15, 0x14, 0x07, 0x06, 0x05, 0x04, 0x03, 0x02, 0x01, 0x00,
];
// gCgb3Vol: la onda solo tiene 4 volúmenes (mudo, 25 %, 50 %, 100 %): cuántos bits se le quitan a la muestra
const CORRE_ONDA = [4, 4, 2, 2, 2, 2, 2, 2, 1, 1, 1, 1, 1, 1, 0, 0];

// Registro de frecuencia de las cuadradas y la onda (MidiKeyToCgbFreq)
function registroGb(clave, fino) {
  let k = clave;
  if (k <= 35) { k = 0; fino = 0; } else { k -= 36; if (k > 130) { k = 130; fino = 255; } }
  const v = (x) => FREQ_GB[x % 12] >> Math.floor(x / 12);
  const a = v(k), b = v(k + 1);
  return Math.max(0, Math.min(2047, a + ((fino * (b - a)) >> 8) + 2048));
}

// Frecuencia del reloj del ruido según NR43 (524288 Hz / r / 2^(s+1), con r = 0 como 0,5)
const relojRuido = (nr43) => 524288 / ((nr43 & 7) || 0.5) / 2 ** ((nr43 >> 4) + 1);

const acotar = (v, a, b) => (v < a ? a : v > b ? b : v);

export class Reproductor {
  // cancion: el JSON extraído; muestras: Int8Array con todo el banco; hz: frecuencia de salida
  constructor(cancion, muestras, hz) {
    this.c = cancion;
    this.s8 = muestras;
    this.hz = hz;
    const modo = cancion.modo && FRECUENCIAS.includes(cancion.modo.hz) ? cancion.modo : MODO_ESMERALDA;
    this.hzMezcla = modo.hz;
    this.maxCanales = acotar(modo.canales | 0, 1, 12);
    this.volMaestro = acotar(modo.volumen | 0, 0, 15) + 1;
    this.porCuadro = POR_CUADRO[FRECUENCIAS.indexOf(modo.hz)];
    this.bpm = 150;
    this.tempoAcum = 0;
    this.ds = new Array(this.maxCanales).fill(null); // voces de muestras
    this.gb = [null, null, null, null]; // canales del Game Boy (uno de cada uno)
    this.c15 = 0; // el contador de 15 cuadros que acomoda las envolventes del Game Boy a su reloj de 64 Hz
    this.muestrasPorCuadro = hz / CUADROS_POR_SEGUNDO;
    this.razon = this.porCuadro / this.muestrasPorCuadro;
    this.resto = 0;
    this.q = 0; // muestra de salida dentro del cuadro
    this.n = 0; // muestras generadas
    this.pistas = cancion.pistas.map((p, indice) => ({
      indice, ev: p.ev, bucle: p.bucle, idx: 0, tick: 0, vueltas: 0,
      vol: 100, pan: 0, bend: 0, bendr: 2, lfos: 22, lfodl: 0, lfodlC: 0, lfoC: 0, mod: 0, modt: 0, modM: 0,
      tune: 0, keysh: 0, voz: 0, prio: 0, ecoVol: 0, ecoLargo: 0,
    }));
    // La pista que marca el bucle de toda la canción: la primera que tiene uno
    this.pistaBucle = this.pistas.find((p) => p.bucle && p.bucle[1] > p.bucle[0]) || null;
    this.inicioBucle = null; // en muestras
    this.finBucle = null;
    // el búfer del mezclador (8 bits por lado) da la vuelta cada `anillo` cuadros: el eco lee lo de una vuelta atrás
    this.reverb = acotar(cancion.reverb | 0, 0, 127);
    this.anillo = Math.max(2, Math.floor(BUFER_DMA / this.porCuadro));
    this.bufL = new Int8Array(this.porCuadro * this.anillo);
    this.bufR = new Int8Array(this.porCuadro * this.anillo);
    this.ranura = 0;
    this.sumaL = new Int32Array(this.porCuadro);
    this.sumaR = new Int32Array(this.porCuadro);
    this.dsL = this.bufL.subarray(0, this.porCuadro);
    this.dsR = this.bufR.subarray(0, this.porCuadro);
    // la salida de la consola pasa por un condensador: se le quita la componente continua
    this.dcK = 1 - (2 * Math.PI * 20) / hz;
    this.dcL = [0, 0];
    this.dcR = [0, 0];
  }

  // ¿Ya no va a sonar nada más? (para efectos y canciones sin bucle). Sin notas, el eco puede seguir sonando
  // un rato: termina cuando el búfer del mezclador queda en cero.
  terminado() {
    if (this.ds.some((c) => c && !c.muerto) || this.gb.some((c) => c && !c.muerto)) return false;
    if (!this.pistas.every((p) => !p.bucle && p.idx >= p.ev.length)) return false;
    return !this.reverb || (this.bufL.every((v) => v === 0) && this.bufR.every((v) => v === 0));
  }

  * canales() {
    for (const c of this.ds) if (c && !c.muerto) yield c;
    for (const c of this.gb) if (c && !c.muerto) yield c;
  }

  // ------------------------------------------------------------ secuenciador

  tickPista(p) {
    for (const ch of this.canales()) {
      if (ch.pista === p && ch.gate > 0 && --ch.gate === 0) ch.suelto = true;
    }
    let t = p.tick;
    if (p === this.pistaBucle && this.inicioBucle === null && p.vueltas === 0 && t === p.bucle[0]) this.inicioBucle = this.n;
    for (let guarda = 0; guarda < 4096; guarda++) {
      if (p.idx < p.ev.length) {
        const e = p.ev[p.idx];
        if (e[0] === t) { this.ejecutar(p, e); p.idx++; continue; }
        if (e[0] > t) break;
        p.idx++; // evento atrasado (no debería pasar)
        continue;
      }
      if (p.bucle && t >= p.bucle[1]) {
        if (p.bucle[1] <= p.bucle[0]) { p.bucle = null; break; }
        if (p === this.pistaBucle && p.vueltas === 0) {
          this.finBucle = this.n;
          if (this.inicioBucle === null) this.inicioBucle = 0;
        }
        p.vueltas++;
        t = p.bucle[0];
        p.idx = p.bucle[2];
        continue;
      }
      break;
    }
    p.tick = t + 1;
    // vibrato / trémolo: un LFO triangular que avanza una vez por tick
    if (p.lfos && p.mod) {
      if (p.lfodlC > 0) p.lfodlC--;
      else {
        p.lfoC = (p.lfoC + p.lfos) & 0xFF;
        const c = p.lfoC;
        const r = c < 0x40 ? c : c < 0xC0 ? 0x80 - c : c - 0x100;
        p.modM = (p.mod * r) >> 6;
      }
    }
  }

  ejecutar(p, e) {
    switch (e[1]) {
      case EV.NOTA: this.notaOn(p, e[2], e[3], e[4]); break;
      case EV.FIN_NOTA:
        for (const ch of this.canales()) if (ch.pista === p && ch.clave === e[2] && !ch.suelto) ch.suelto = true;
        break;
      case EV.VOZ: p.voz = e[2]; break;
      case EV.VOL: p.vol = e[2]; break;
      case EV.PAN: p.pan = e[2]; break;
      case EV.BEND: p.bend = e[2]; break;
      case EV.BENDR: p.bendr = e[2]; break;
      case EV.LFOS: p.lfos = e[2]; if (!p.lfos) { p.lfoC = 0; p.modM = 0; } break;
      case EV.LFODL: p.lfodl = e[2]; break;
      case EV.MOD: p.mod = e[2]; if (!p.mod) { p.lfoC = 0; p.modM = 0; } break;
      case EV.MODT: p.modt = e[2]; break;
      case EV.TUNE: p.tune = e[2]; break;
      case EV.TEMPO: if (e[2] > 0) this.bpm = e[2]; break;
      case EV.KEYSH: p.keysh = e[2]; break;
      case EV.ECO_VOL: p.ecoVol = e[2]; break;
      case EV.ECO_LARGO: p.ecoLargo = e[2]; break;
      case EV.PRIO: p.prio = e[2]; break;
      default:
    }
  }

  // Una voz de muestras para una nota nueva (como ply_note): una libre; si no, una que se esté soltando
  // (la de menor prioridad y, a igual prioridad, la de la pista más alta); si no, una sonando de menor
  // prioridad o de una pista igual o más alta. Si todas son de pistas más bajas, la nota no suena.
  vozLibre(p) {
    let mejor = -1, mPrio = p.prio, mPista = p.indice, soltandose = false;
    for (let i = 0; i < this.maxCanales; i++) {
      const ch = this.ds[i];
      if (!ch || ch.muerto) return i;
      if (ch.suelto) {
        if (!soltandose) { soltandose = true; mejor = i; mPrio = ch.prio; mPista = ch.pista.indice; continue; }
      } else if (soltandose) continue;
      if (ch.prio < mPrio || (ch.prio === mPrio && ch.pista.indice >= mPista)) { mejor = i; mPrio = ch.prio; mPista = ch.pista.indice; }
    }
    return mejor;
  }

  notaOn(p, clave, vel, largo) {
    let tono = this.c.instrumentos[p.voz];
    if (!tono) return;
    let claveTono = clave, paneo = 0;
    if (tono.t === 'ritmo' || tono.t === 'division') {
      const i = tono.mapa[clave];
      const sub = i >= 0 ? tono.subs[i] : null;
      if (!sub) return;
      if (tono.t === 'ritmo') { claveTono = sub.clave; paneo = Number.isInteger(sub.pan) ? acotar(sub.pan * 2, -128, 126) : 0; }
      tono = sub;
    }
    const ch = {
      pista: p, tono, clave, claveTono, vel, gate: largo > 0 ? largo : -1, suelto: false, muerto: false, nuevo: true,
      prio: p.prio, ecoVol: p.ecoVol, ecoLargo: p.ecoLargo, eco: false, paneo, rv: 0, lv: 0, fase: 0,
    };
    if (tono.t === 'muestra') {
      const m = this.c.muestras[tono.m];
      if (!m) return;
      const i = this.vozLibre(p);
      if (i < 0) return;
      if (this.ds[i]) this.ds[i].muerto = true;
      Object.assign(ch, { m, env: 0, pos: tono.inversa ? m.largo - 1 : 0, paso: 0, eR: 0, eL: 0 });
      this.ds[i] = ch;
    } else {
      // un solo canal de cada tipo: la nota nueva se lo queda si el que suena se está soltando, es de menor
      // prioridad o de una pista igual o más alta
      const i = tono.hw - 1, viejo = this.gb[i];
      if (viejo && !viejo.muerto && !viejo.suelto && (viejo.prio > p.prio || (viejo.prio === p.prio && viejo.pista.indice < p.indice))) return;
      if (viejo) viejo.muerto = true;
      Object.assign(ch, {
        nivel: 0, meta: 0, metaS: 0, cont: 0, lado: 3, callado: false, fase2: 0, lfsr: 0x7FFF, reg: 0, paso: 0,
        // el contador de duración del hardware (1/256 s por paso) y el barrido de la cuadrada 1 (1/128 s por paso)
        quedan: tono.largo ? (((tono.t === 'onda' ? 256 : 64) - (tono.t === 'onda' ? tono.largo : tono.largo & 63)) / 256) * this.hz : -1,
        barrido: tono.barrido ?? 0, cuentaBarrido: 0,
      });
      this.gb[i] = ch;
    }
    p.lfodlC = p.lfodl;
    if (p.lfodl) { p.lfoC = 0; p.modM = 0; }
    this.parametros(ch);
    if (ch.barrido) ch.cuentaBarrido = (((ch.barrido >> 4) & 7) / 128) * this.hz;
  }

  // ------------------------------------------------------------ por cuadro

  // Volumen por lado (TrkVolPitSet + ChnVolSetAsm) y altura de la voz, 0-255 por lado
  parametros(ch) {
    const p = ch.pista;
    let x = p.vol * 2;
    if (p.modt === 1) x = (x * (p.modM + 128)) >> 7;
    const y = acotar(2 * p.pan + (p.modt === 2 ? p.modM : 0), -128, 127);
    const mr = ((y + 128) * x) >> 8, ml = ((127 - y) * x) >> 8;
    ch.rv = Math.min(255, (ch.vel * (128 + ch.paneo) * mr) >> 14);
    ch.lv = Math.min(255, (ch.vel * (127 - ch.paneo) * ml) >> 14);
    // altura en 1/256 de semitono
    let a = (p.tune + p.bend * p.bendr) * 4 + p.keysh * 256;
    if (p.modt === 0) a += 16 * p.modM;
    const clave = Math.max(0, ch.claveTono + (a >> 8)), fino = a & 255;
    const t = ch.tono;
    if (t.t === 'muestra') {
      if (t.fija) ch.paso = 1; // las fijas van a una muestra por paso del mezclador
      else {
        const base = ch.m.hz > 1000 && ch.m.hz < 100000 ? ch.m.hz : this.hzMezcla;
        ch.paso = (base * 2 ** ((Math.min(clave, 178) + fino / 256 - 60) / 12)) / this.hzMezcla;
      }
    } else if (t.t === 'ruido') {
      ch.reg = RUIDO[clave <= 20 ? 0 : Math.min(59, clave - 21)];
      ch.paso = relojRuido(ch.reg) / this.hz;
    } else if (!ch.barrido || ch.nuevo) {
      ch.reg = registroGb(clave, fino);
      this.pasoGb(ch);
    }
  }

  pasoGb(ch) {
    const d = 2048 - ch.reg;
    ch.paso = ch.tono.t === 'onda' ? 2097152 / d / this.hz : 131072 / d / this.hz;
  }

  // Envolvente de una voz de muestras (SoundMainRAM): ataque suma, decaimiento y liberación multiplican por x/256
  envolventeDs(ch) {
    const [ataque, decaimiento, sostenido, liberacion] = ch.tono.env;
    let e = ch.env;
    if (ch.nuevo) {
      ch.nuevo = false; ch.fase = 0; e = 0;
      if (ch.suelto) { ch.muerto = true; return; } // se soltó antes de sonar
    }
    if (ch.eco) {
      if (--ch.ecoLargo <= 0) { ch.muerto = true; return; }
    } else if (ch.suelto) {
      e = (e * liberacion) >> 8;
      if (e <= ch.ecoVol) {
        if (!ch.ecoVol) { ch.muerto = true; return; }
        e = ch.ecoVol;
        ch.eco = true;
      }
    } else if (ch.fase === 1) {
      e = (e * decaimiento) >> 8;
      if (e <= sostenido) {
        e = sostenido;
        if (!e) {
          if (!ch.ecoVol) { ch.muerto = true; return; }
          e = ch.ecoVol;
          ch.eco = true;
        } else ch.fase = 2;
      }
    } else if (ch.fase === 0) {
      e += ataque;
      if (e >= 255) { e = 255; ch.fase = 1; }
    }
    ch.env = e;
    const g = (e * this.volMaestro) >> 4;
    ch.eR = (ch.rv * g) >> 8;
    ch.eL = (ch.lv * g) >> 8;
  }

  // Volumen meta del canal del Game Boy (CgbModVol): la suma de los dos lados, de 0 a 15, y por qué lado sale
  metaGb(ch) {
    const r = ch.rv, l = ch.lv;
    ch.lado = r >= l ? (r >> 1 >= l ? 1 : 3) : (l >> 1 >= r ? 2 : 3); // 1 derecha, 2 izquierda, 3 los dos
    ch.meta = Math.min(15, (r + l) >> 4);
    ch.metaS = (ch.meta * ch.tono.env[2] + 15) >> 4;
  }

  // Envolvente del Game Boy (CgbSound): sube o baja de a un nivel cada N cuadros
  envolventeGb(ch, c15) {
    const [ataque, decaimiento, sostenido, liberacion] = ch.tono.env;
    const paso = () => { ch.cont--; if (c15 === 0 && ch.cont > 0) ch.cont--; };
    const eco = () => {
      ch.nivel = (ch.meta * ch.ecoVol + 0xFF) >> 8;
      if (ch.nivel) ch.eco = true; else ch.muerto = true;
    };
    const sostener = () => {
      if (!sostenido) { ch.fase = 3; eco(); return; }
      ch.fase = 2; ch.nivel = ch.metaS; ch.cont = 7; paso();
    };
    const decaer = () => {
      ch.fase = 1; ch.cont = decaimiento;
      if (decaimiento) { ch.nivel = ch.meta; paso(); } else sostener();
    };
    if (ch.nuevo) {
      ch.nuevo = false;
      if (ch.suelto) { ch.muerto = true; return; }
      this.metaGb(ch);
      ch.fase = 0; ch.cont = ataque;
      if (ataque) { ch.nivel = 0; paso(); } else decaer();
      return;
    }
    if (ch.eco) { if (--ch.ecoLargo <= 0) ch.muerto = true; return; }
    if (ch.suelto && ch.fase !== 3) {
      ch.fase = 3; ch.cont = liberacion;
      if (liberacion) paso(); else eco();
      return;
    }
    if (ch.cont === 0) {
      this.metaGb(ch);
      if (ch.fase === 3) {
        if (--ch.nivel <= 0) { eco(); return; }
        ch.cont = liberacion;
      } else if (ch.fase === 2) {
        ch.nivel = ch.metaS; ch.cont = 7;
      } else if (ch.fase === 1) {
        if (--ch.nivel <= ch.metaS) { sostener(); return; }
        ch.cont = decaimiento;
      } else {
        if (++ch.nivel >= ch.meta) { decaer(); return; }
        ch.cont = ataque;
      }
    }
    paso();
  }

  cuadro() {
    // 1. secuenciador (MPlayMain)
    this.tempoAcum += this.bpm;
    while (this.tempoAcum >= 150) {
      this.tempoAcum -= 150;
      for (const p of this.pistas) this.tickPista(p);
    }
    for (const ch of this.canales()) this.parametros(ch);
    // 2. canales del Game Boy (CgbSound)
    this.c15 = this.c15 ? this.c15 - 1 : 14;
    for (const ch of this.gb) if (ch && !ch.muerto) this.envolventeGb(ch, this.c15);
    // 3. mezclador de muestras (SoundMainRAM): eco y luego cada voz, todo en 8 bits
    for (const ch of this.ds) if (ch && !ch.muerto) this.envolventeDs(ch);
    this.mezclarDs();
  }

  mezclarDs() {
    const n = this.porCuadro, bL = this.bufL, bR = this.bufR, sL = this.sumaL, sR = this.sumaR;
    const a = this.ranura * n, b = ((this.ranura + 1) % this.anillo) * n;
    if (this.reverb) {
      const rv = this.reverb;
      for (let i = 0; i < n; i++) {
        const v = (bL[a + i] + bR[a + i] + bL[b + i] + bR[b + i]) * rv;
        sL[i] = sR[i] = (v >> 9) + ((v >> 8) & 1);
      }
    } else { sL.fill(0); sR.fill(0); }
    const s8 = this.s8;
    for (const ch of this.ds) {
      if (!ch || ch.muerto) continue;
      const m = ch.m, base = m.inicio, largo = m.largo, bucle = m.bucle, paso = ch.paso, eR = ch.eR, eL = ch.eL;
      let pos = ch.pos;
      if (ch.tono.inversa) {
        for (let i = 0; i < n; i++) {
          const ip = pos | 0;
          if (ip < 0) { ch.muerto = true; break; }
          const v = s8[base + ip];
          sL[i] += (v * eL) >> 8; sR[i] += (v * eR) >> 8;
          pos -= paso;
        }
      } else if (ch.tono.fija) {
        for (let i = 0; i < n; i++) {
          const v = s8[base + pos];
          sL[i] += (v * eL) >> 8; sR[i] += (v * eR) >> 8;
          if (++pos >= largo) {
            if (bucle !== null && largo > bucle) pos = bucle;
            else { ch.muerto = true; break; }
          }
        }
      } else {
        for (let i = 0; i < n; i++) {
          const ip = pos | 0;
          const s0 = s8[base + ip];
          const s1 = ip + 1 < largo ? s8[base + ip + 1] : bucle !== null ? s8[base + bucle] : s0;
          const v = s0 + Math.trunc((s1 - s0) * (pos - ip));
          sL[i] += (v * eL) >> 8; sR[i] += (v * eR) >> 8;
          pos += paso;
          if (pos >= largo) {
            if (bucle !== null && largo > bucle) pos = bucle + ((pos - largo) % (largo - bucle));
            else { ch.muerto = true; break; }
          }
        }
      }
      ch.pos = pos;
    }
    for (let i = 0; i < n; i++) {
      bL[a + i] = acotar(sL[i], -128, 127);
      bR[a + i] = acotar(sR[i], -128, 127);
    }
    this.dsL = bL.subarray(a, a + n);
    this.dsR = bR.subarray(a, a + n);
    this.ranura = (this.ranura + 1) % this.anillo;
  }

  // ------------------------------------------------------------ síntesis a la frecuencia de salida

  // Canales del Game Boy: valores de 0 a 15 sin signo, como en la consola (×16 en la escala de -512..511)
  mezclarGb(L, R, i0, k) {
    for (const ch of this.gb) {
      if (!ch || ch.muerto || ch.callado) continue; // con volumen 0 igual corren su duración y su barrido
      const t = ch.tono, izq = ch.lado & 2 ? 16 : 0, der = ch.lado & 1 ? 16 : 0;
      let f = ch.fase2, paso = ch.paso;
      for (let i = i0; i < i0 + k; i++) {
        if (ch.quedan >= 0 && --ch.quedan < 0) { ch.callado = true; break; }
        if (ch.barrido && --ch.cuentaBarrido <= 0) {
          ch.cuentaBarrido += (((ch.barrido >> 4) & 7) / 128) * this.hz;
          const corre = ch.barrido & 7, d = ch.reg >> corre;
          const nuevo = ch.barrido & 8 ? ch.reg - d : ch.reg + d;
          if (nuevo > 2047) { ch.callado = true; break; }
          if (corre) { ch.reg = Math.max(0, nuevo); this.pasoGb(ch); paso = ch.paso; }
        }
        let v;
        if (t.t === 'cuadrada') {
          v = f < CICLOS[t.ciclo] ? ch.nivel : 0;
          f += paso;
          if (f >= 1) f -= Math.floor(f);
        } else if (t.t === 'onda') {
          v = t.onda[f | 0] >> CORRE_ONDA[ch.nivel];
          f += paso;
          if (f >= 32) f -= 32 * Math.floor(f / 32);
        } else {
          f += paso;
          while (f >= 1) {
            f -= 1;
            const bit = (ch.lfsr ^ (ch.lfsr >> 1)) & 1;
            ch.lfsr = (ch.lfsr >> 1) | (bit << 14);
            if (t.corto) ch.lfsr = (ch.lfsr & ~0x40) | (bit << 6);
          }
          v = ch.lfsr & 1 ? 0 : ch.nivel;
        }
        L[i] += v * izq; R[i] += v * der;
      }
      ch.fase2 = f;
    }
  }

  // Llena L y R (Float32Array en cero) desde la posición `desde`, `cuantas` muestras.
  render(L, R, desde = 0, cuantas = L.length - desde) {
    let i = desde;
    const fin = desde + cuantas;
    while (i < fin) {
      if (this.resto <= 0) { this.cuadro(); this.resto += this.muestrasPorCuadro; this.q = 0; }
      const k = Math.min(fin - i, Math.ceil(this.resto));
      this.mezclarGb(L, R, i, k);
      this.salida(L, R, i, k);
      i += k;
      this.resto -= k;
      this.n += k;
    }
  }

  // Suma las muestras del cuadro (cada valor del mezclador se repite hasta el siguiente) y saca la continua
  salida(L, R, i0, k) {
    const dL = this.dsL, dR = this.dsR, ult = this.porCuadro - 1, razon = this.razon, K = this.dcK;
    const cL = this.dcL, cR = this.dcR, g = GANANCIA / 512;
    for (let j = 0; j < k; j++) {
      const i = i0 + j, d = Math.min(ult, ((this.q + j) * razon) | 0);
      const xl = L[i] + dL[d] * 4, xr = R[i] + dR[d] * 4;
      cL[1] = xl - cL[0] + K * cL[1]; cL[0] = xl;
      cR[1] = xr - cR[0] + K * cR[1]; cR[0] = xr;
      const l = cL[1] * g, r = cR[1] * g;
      L[i] = l > 1 ? 1 : l < -1 ? -1 : l;
      R[i] = r > 1 ? 1 : r < -1 ? -1 : r;
    }
    this.q += k;
  }
}

// Genera la canción completa para tocarla en bucle: la introducción, una vuelta del bucle y,
// sumada al principio del bucle, la "cola" de las notas que siguen sonando al dar la vuelta.
// Devuelve { L, R, inicioBucle, finBucle } (en muestras; sin bucle, ambos son null).
export function renderizar(cancion, muestras, hz, { maxSegundos = 360, colaSegundos = 2, maxSinBucle = 20 } = {}) {
  const rep = new Reproductor(cancion, muestras, hz);
  const bloque = Math.round(hz / 10);
  const max = Math.round(maxSegundos * hz);
  let L = new Float32Array(hz * 30), R = new Float32Array(hz * 30);
  let n = 0;
  const crecer = () => {
    const L2 = new Float32Array(L.length * 2), R2 = new Float32Array(R.length * 2);
    L2.set(L); R2.set(R); L = L2; R = R2;
  };
  const cola = Math.round(colaSegundos * hz);
  const limiteSinBucle = rep.pistaBucle ? max : Math.round(maxSinBucle * hz);
  while (n < Math.min(max, limiteSinBucle)) {
    if (n + bloque > L.length) crecer();
    rep.render(L, R, n, bloque);
    n += bloque;
    if (rep.finBucle !== null && n >= rep.finBucle + cola) break;
    if (!rep.pistaBucle && rep.terminado()) break;
  }
  if (rep.finBucle !== null && rep.finBucle > rep.inicioBucle) {
    const ini = rep.inicioBucle, finB = rep.finBucle;
    const sobra = Math.min(n - finB, finB - ini);
    for (let i = 0; i < sobra; i++) { L[ini + i] += L[finB + i]; R[ini + i] += R[finB + i]; }
    return { L: L.slice(0, finB), R: R.slice(0, finB), inicioBucle: ini, finBucle: finB };
  }
  // sin bucle: recortar el silencio final
  let fin = n;
  while (fin > 0 && Math.abs(L[fin - 1]) < 1e-4 && Math.abs(R[fin - 1]) < 1e-4) fin--;
  return { L: L.slice(0, fin), R: R.slice(0, fin), inicioBucle: null, finBucle: null };
}
