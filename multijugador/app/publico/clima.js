// El clima del mapa, encima de todo lo del mundo y debajo de los textos: lluvia, tormenta (con relámpagos), nieve,
// ceniza volcánica, tormenta de arena, niebla, sombra (bosques y barcos oscuros), sequía (sol que quema) y bajo el
// agua. Cada mapa trae el de la ROM (mapa.clima, el byte "weather" de su cabecera) y la historia puede ponerle otro
// (estado.climas: { mapa: nombre }, ver servidor/historia.mjs).
//
// Todo se calcula con la hora (sin estado por gota) y en coordenadas del mundo, así la lluvia no se mueve contigo
// cuando caminas. Se pinta en la pantalla del GBA (pixeles de 1x1), con colores como los del juego.

// WEATHER_* de include/constants/weather.h -> nombre
const DE_LA_ROM = {
  3: 'lluvia', 4: 'nieve', 5: 'tormenta', 6: 'niebla', 7: 'ceniza', 8: 'arena', 9: 'niebla', 10: 'submarino',
  11: 'sombra', 12: 'sequia', 13: 'diluvio', 14: 'submarino', 20: 'lluvia', 21: 'lluvia',
};
export const CLIMAS = ['lluvia', 'diluvio', 'tormenta', 'nieve', 'ceniza', 'arena', 'niebla', 'sombra', 'sequia', 'submarino'];

export function climaDe(mapa, climas) {
  const propio = climas && typeof climas === 'object' ? climas[mapa?.id] : undefined;
  if (propio === 'despejado') return null;
  if (CLIMAS.includes(propio)) return propio;
  return DE_LA_ROM[mapa?.clima] ?? null;
}

// Números al azar fijos para la partícula i (0..1)
const azar = (i, k) => {
  const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const modulo = (a, n) => ((a % n) + n) % n;

const LLUVIA = { lluvia: 48, diluvio: 110, tormenta: 90 };

export class Clima {
  constructor() {
    this.nombre = null;
    this.desde = 0; // cuándo empezó (entra poco a poco)
    this.rayo = null; // { hasta } el destello de un relámpago
    this.proximoRayo = 0;
    this.niebla = null; // lienzo con la textura de la niebla
  }

  poner(nombre, ahora) {
    if (nombre === this.nombre) return;
    this.nombre = nombre;
    this.desde = ahora;
    this.rayo = null;
    this.proximoRayo = ahora + 4000 + Math.random() * 6000;
  }

  // ¿Hubo un relámpago ahora? (para que suene algo, si se quiere)
  dibujar(g, ahora, camX, camY, W, H) {
    const n = this.nombre;
    if (!n) return false;
    const entra = Math.min(1, (ahora - this.desde) / 1200); // aparece en un segundo
    g.save();
    let rayo = false;
    if (n === 'sombra') {
      g.fillStyle = `rgba(8, 12, 32, ${0.32 * entra})`;
      g.fillRect(0, 0, W, H);
    } else if (n === 'sequia') {
      g.globalCompositeOperation = 'soft-light';
      g.fillStyle = `rgba(255, 180, 80, ${(0.7 + Math.sin(ahora / 900) * 0.1) * entra})`;
      g.fillRect(0, 0, W, H);
      g.globalCompositeOperation = 'source-over';
      g.fillStyle = `rgba(255, 236, 170, ${0.16 * entra})`;
      g.fillRect(0, 0, W, H);
    } else if (n === 'submarino') {
      g.fillStyle = `rgba(16, 64, 150, ${0.28 * entra})`;
      g.fillRect(0, 0, W, H);
      this.burbujas(g, ahora, camX, camY, W, H, entra);
    } else if (LLUVIA[n]) {
      g.fillStyle = `rgba(10, 16, 40, ${(n === 'lluvia' ? 0.16 : 0.28) * entra})`;
      g.fillRect(0, 0, W, H);
      this.lluvia(g, ahora, camX, camY, W, H, Math.round(LLUVIA[n] * entra), n !== 'lluvia');
      if (n === 'tormenta') rayo = this.relampago(g, ahora, W, H);
    } else if (n === 'nieve') {
      g.fillStyle = `rgba(200, 220, 255, ${0.08 * entra})`;
      g.fillRect(0, 0, W, H);
      this.copos(g, ahora, camX, camY, W, H, Math.round(110 * entra), ['#ffffff', '#e8f0ff', '#c8d8f0'], 0.018, 2);
    } else if (n === 'ceniza') {
      g.fillStyle = `rgba(60, 52, 44, ${0.2 * entra})`;
      g.fillRect(0, 0, W, H);
      this.copos(g, ahora, camX, camY, W, H, Math.round(130 * entra), ['#8c847c', '#5c544c', '#b8b0a8'], 0.012, 2);
    } else if (n === 'arena') {
      g.fillStyle = `rgba(200, 150, 70, ${0.3 * entra})`;
      g.fillRect(0, 0, W, H);
      this.arena(g, ahora, camX, camY, W, H, Math.round(140 * entra));
    } else if (n === 'niebla') {
      this.pintarNiebla(g, ahora, camX, camY, W, H, entra);
    }
    g.restore();
    return rayo;
  }

  // Gotas: rayitas de 1 pixel que caen en diagonal (hacia la izquierda, como en el juego)
  lluvia(g, ahora, camX, camY, W, H, n, fuerte) {
    const largo = fuerte ? 10 : 8, vy = fuerte ? 0.42 : 0.34, vx = -vy * 0.32;
    const AW = W + 64, AH = H + 64;
    g.fillStyle = fuerte ? 'rgba(200, 216, 248, 0.85)' : 'rgba(184, 204, 240, 0.8)';
    for (let i = 0; i < n; i++) {
      const v = 0.85 + azar(i, 3) * 0.3;
      const x = modulo(azar(i, 1) * AW + ahora * vx * v - camX, AW) - 32;
      const y = modulo(azar(i, 2) * AH + ahora * vy * v - camY, AH) - 32;
      for (let k = 0; k < largo; k += 2) g.fillRect(Math.round(x - k * 0.32), Math.round(y - k), 1, 2);
    }
    // salpicaduras en el suelo
    g.fillStyle = 'rgba(220, 232, 255, 0.7)';
    const ns = Math.round(n / 4);
    for (let i = 0; i < ns; i++) {
      const fase = modulo(ahora / 260 + azar(i, 5) * 10, 1);
      if (fase > 0.4) continue;
      const x = modulo(azar(i, 6) * W * 3 - camX, W), y = modulo(azar(i, 7) * H * 3 - camY, H);
      const r = fase < 0.2 ? 1 : 2;
      g.fillRect(Math.round(x - r), Math.round(y), 1, 1);
      g.fillRect(Math.round(x + r), Math.round(y), 1, 1);
    }
  }

  relampago(g, ahora, W, H) {
    let nuevo = false;
    if (ahora >= this.proximoRayo) {
      this.rayo = { desde: ahora, dos: Math.random() < 0.5 };
      this.proximoRayo = ahora + 5000 + Math.random() * 9000;
      nuevo = true;
    }
    if (this.rayo) {
      const t = ahora - this.rayo.desde;
      // un destello (o dos) que se apaga
      const a = t < 80 ? 0.75 : t < 160 ? 0.15 : this.rayo.dos && t < 260 ? 0.6 : Math.max(0, 0.35 - (t - 260) / 900);
      if (t > 1200) this.rayo = null;
      if (a > 0) { g.fillStyle = `rgba(248, 248, 255, ${a})`; g.fillRect(0, 0, W, H); }
    }
    return nuevo;
  }

  // Nieve y ceniza: caen despacio y se mecen
  copos(g, ahora, camX, camY, W, H, n, colores, vy, tam) {
    const AW = W + 32, AH = H + 32;
    for (let i = 0; i < n; i++) {
      const v = 0.7 + azar(i, 3) * 0.6;
      const mece = Math.sin(ahora / (600 + azar(i, 4) * 500) + i) * 6;
      const x = modulo(azar(i, 1) * AW + mece - camX - ahora * 0.004 * v, AW) - 16;
      const y = modulo(azar(i, 2) * AH + ahora * vy * v - camY, AH) - 16;
      g.fillStyle = colores[i % colores.length];
      const t = tam === 2 && azar(i, 8) < 0.4 ? 1 : tam;
      g.fillRect(Math.round(x), Math.round(y), t, t);
    }
  }

  // Arena: granos que cruzan rápido de derecha a izquierda y ráfagas más claras
  arena(g, ahora, camX, camY, W, H, n) {
    const AW = W + 64;
    for (let i = 0; i < n; i++) {
      const v = 0.18 + azar(i, 3) * 0.2;
      const x = modulo(azar(i, 1) * AW - ahora * v - camX, AW) - 32;
      const y = modulo(azar(i, 2) * H + Math.sin(ahora / 300 + i) * 3 - camY, H);
      g.fillStyle = i % 3 ? 'rgba(232, 200, 136, 0.9)' : 'rgba(168, 128, 72, 0.9)';
      g.fillRect(Math.round(x), Math.round(y), i % 4 ? 2 : 3, 1);
    }
  }

  burbujas(g, ahora, camX, camY, W, H, entra) {
    const n = Math.round(18 * entra), AH = H + 32;
    g.strokeStyle = 'rgba(200, 232, 255, 0.8)';
    g.lineWidth = 1;
    for (let i = 0; i < n; i++) {
      const v = 0.02 + azar(i, 3) * 0.02;
      const x = modulo(azar(i, 1) * W * 2 + Math.sin(ahora / 400 + i) * 3 - camX, W);
      const y = modulo(azar(i, 2) * AH - ahora * v - camY, AH) - 16;
      g.fillStyle = 'rgba(200, 232, 255, 0.7)';
      const r = 1 + (i % 3);
      g.fillRect(Math.round(x), Math.round(y), r, r);
    }
  }

  // Niebla: una textura suave que se desliza (dos capas a distinta velocidad)
  pintarNiebla(g, ahora, camX, camY, W, H, entra) {
    if (!this.niebla) this.niebla = texturaNiebla(256, 128);
    const t = this.niebla;
    g.globalAlpha = 0.55 * entra;
    for (const [v, k] of [[0.012, 1], [0.02, 0.7]]) {
      const ox = modulo(-ahora * v - camX * k, t.width), oy = modulo(-camY * k, t.height);
      for (let x = -ox; x < W; x += t.width) for (let y = -oy; y < H; y += t.height) g.drawImage(t, Math.round(x), Math.round(y));
    }
    g.globalAlpha = 1;
  }
}

// Manchas blancas suaves que se repiten sin costuras
function texturaNiebla(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  for (let i = 0; i < 26; i++) {
    const x = azar(i, 11) * w, y = azar(i, 12) * h, r = 18 + azar(i, 13) * 34;
    for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) {
      const gr = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
      gr.addColorStop(0, 'rgba(236, 240, 248, 0.35)');
      gr.addColorStop(1, 'rgba(236, 240, 248, 0)');
      g.fillStyle = gr;
      g.fillRect(x + dx - r, y + dy - r, r * 2, r * 2);
    }
  }
  return c;
}
