// Secuencias locales. Ninguna modifica las coordenadas de red ni el progreso de otra persona.
export function rescateActivo(mapa, historia) {
  return mapa?.id === '0.16' && historia?.activa && !historia.ocultos.has('abedul-campo');
}

export function temaDe(mapa, historia) {
  return rescateActivo(mapa, historia) ? 410 : mapa.musica;
}

// Corre por el claro sobre el desnivel, sin pisar la bolsa. El profesor lleva dos pasos de ventaja.
const vueltas = [[8,12],[9,12],[10,12],[11,12],[12,12],[12,11],[12,10],[11,10],[10,10],[9,10],[8,10],[7,10],[7,11],[7,12]];
export function persecucion(actor, ms) {
  const t = ms / 152 + (actor === 'rescate' ? 0 : 2);
  const k = Math.floor(t), u = t - k;
  const [x,y] = vueltas[k % vueltas.length], [a,b] = vueltas[(k + 1) % vueltas.length];
  const dir = a > x ? 4 : a < x ? 3 : b > y ? 1 : 2;
  const f = u < 0.24 ? Math.min(dir, 3) - 1 : (dir === 1 ? 3 : dir === 2 ? 5 : 7) + k % 2;
  return { px: (x + (a-x)*u)*16, py: (y + (b-y)*u)*16 - Math.sin(u * Math.PI)*2, dir, f };
}

export function interior(g, hoja, [img, sy], t, w, h) {
  const marcha = t < 112, abrir = Math.min(1, Math.max(0, (t - 116) / 26));
  const x = (w >> 1) - 40, y = (h >> 1) - 40 + (marcha ? Math.round(Math.sin(t*0.54)) : 0);
  g.fillStyle = '#080810';
  g.fillRect(0,0,w,h);
  if (hoja.naturalWidth) g.drawImage(hoja,0,0,80,80,x,y,80,80);
  g.fillStyle = '#ffffeb';
  g.fillRect(x + 64,y + 64 - Math.round(48*abrir),16,Math.round(48*abrir));
  const andar = Math.max(0,t-144), f = andar ? [7,2,8,2][Math.floor(andar/7)%4] : t < 110 ? 0 : 2;
  g.save();
  g.translate(x + 48 + andar,y + 16 + (marcha && t%27 < 3 ? -2 : 0));
  g.scale(-1,1);
  g.drawImage(img,16*f,sy,16,32,0,0,16,32);
  g.restore();
  g.fillStyle = 'rgba(255,255,255,' + Math.max(0,(t-165)/12) + ')';
  g.fillRect(0,0,w,h);
}
