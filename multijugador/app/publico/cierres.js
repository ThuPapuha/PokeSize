// El fondo trae la versión abierta. Tapar solo los accesos que el servidor
// haya cerrado para este jugador, sin tocar el mapa compartido ni sus colisiones.
// Las coordenadas identifican la casilla de viaje, no siempre el hueco dibujado.
const ENTRADAS = {
  '0.26': { '29,87': 'regi' },
  '0.20': { '9,20': 'regi' },
  '0.35': { '7,55': 'regi' },
  '24.0': { '4,2': 'meteoro' },
  '0.46': { '36,6': 'pared' },
  '24.13': { '16,18': 'magma' },
  '0.5': { '70,5': 'compuerta' },
  '0.7': { '31,16': 'reja' },
  '0.31': { '47,8': 'valla', '65,10': 'valla' },
  '0.14': { '8,1': 'valla' },
  '0.8': { '18,41': 'valla', '18,27': 'valla' },
  '34.104': { '8,4': 'mueble' },
  '34.88': { '12,10': 'compuerta' },
  '38.49': { '15,2': 'casino' },
};

export function dibujarCierres(g, mundo, cierres, historia, cx, cy) {
  const { mapa, abajo, arriba } = mundo;
  const tipos = ENTRADAS[mapa.id];
  if (tipos && cierres?.mapa === mapa.id) {
    for (const i of cierres.warps.keys()) {
      const w = mapa.warps[i];
      if (!w) continue;
      const tipo = tipos[w.x + ',' + w.y];
      if (tipo) tapar(tipo, w.x, w.y);
    }
  }
  // En Caoba el portón es un grupo de tres actores invisibles, no un viaje.
  if (mapa.id === '35.22' && historia?.activa && !historia.ocultos.has('puerta-15')
      && mapa.npcs.some(n => n?.actor === 'puerta-15')) tapar('porton', 14, 20);

  function tapar(tipo, x, y) {
    const dx = x * 16 - cx, dy = y * 16 - cy;
    const sx = (mapa.margen + x) * 16, sy = (mapa.margen + y) * 16;
    // Reutilizar la roca, el suelo y los muebles de esta misma estancia.
    const copiar = (a, b, u, v, w, h, imagen = abajo) =>
      g.drawImage(imagen, sx + a, sy + b, w, h, dx + u, dy + v, w, h);
    const rect = (color, u, v, w, h) => {
      g.fillStyle = color;
      g.fillRect(dx + u, dy + v, w, h);
    };
    switch (tipo) {
      case 'regi':
        copiar(-12, -6, 0, -6, 8, 22);
        copiar(20, -6, 8, -6, 8, 22);
        // Las marcas del sello quedan hasta leer la última placa de la Cámara Sellada.
        for (const [u, v] of [[4, 3], [4, 7], [7, 5], [10, 3], [10, 7]]) {
          rect('#bd948c', u, v + 1, 2, 2);
          rect('#423142', u, v, 2, 2);
        }
        break;
      case 'meteoro':
        copiar(48, -8, 0, -8, 16, 24);
        break;
      case 'pared':
        copiar(-16, -8, 0, -8, 16, 24);
        break;
      case 'magma':
        copiar(32, 0, 0, 0, 16, 16);
        copiar(-8, -8, 0, -8, 8, 8);
        copiar(16, -8, 8, -8, 8, 8);
        break;
      case 'mueble':
        copiar(-16, 0, 0, 0, 16, 16);
        for (const capa of [abajo, arriba]) copiar(-16, 24, 0, -16, 16, 32, capa);
        break;
      case 'casino':
        // El jugador se para a la izquierda de las escaleras para bajar.
        copiar(-32, 0, 16, 0, 32, 24);
        break;
      case 'valla':
        for (const u of [0, 13]) {
          rect('#423142', u, 3, 3, 13);
          rect('#ad734a', u + 1, 3, 1, 12);
        }
        for (const v of [4, 10]) {
          rect('#422939', -2, v, 20, 5);
          rect('#de9c63', -1, v + 1, 18, 3);
          rect('#ad6842', -1, v + 2, 18, 2);
          for (const u of [1, 14]) rect('#525263', u, v + 2, 1, 1);
        }
        break;
      case 'reja':
        for (let u = 2; u < 16; u += 4) {
          rect('#525263', u, -4, 2, 20);
          rect('#cecec6', u, -3, 1, 18);
        }
        rect('#848484', 1, 6, 14, 2);
        break;
      case 'compuerta':
      case 'porton': {
        const ancho = tipo === 'porton' ? 48 : 16;
        const alto = tipo === 'porton' ? 32 : 16;
        rect('#393952', 0, 16 - alto, ancho, alto);
        for (let v = 17 - alto; v < 14; v += 4) {
          rect('#bdc6ce', 1, v, ancho - 2, 1);
          rect('#737b94', 1, v + 1, ancho - 2, 2);
        }
        rect('#393952', ancho / 2 - 3, 3, 6, 6);
        rect('#ef5239', ancho / 2 - 2, 4, 4, 2);
        break;
      }
    }
  }
}
