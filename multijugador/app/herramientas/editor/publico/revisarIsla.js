// Lo mínimo para que la Isla Coliseo se pueda jugar (lo usa el editor al pintarla, /isla, y sus pruebas):
//   - que se pise donde te deja el barco y donde el servidor para a cada peleador de los rings;
//   - que a cada NPC del torneo (RECEPCIONISTA, ENFERMERA, ÁRBITRO, MARINERO) se le pueda hablar desde al lado;
//   - y que a todo eso se llegue caminando desde el barco.
// pisable(x, y): esa casilla se camina (sin pared y sin ser agua). Los NPCs tapan su casilla. Devuelve los problemas
// (vacío: se puede jugar).
export function revisarIsla({ ancho, alto, pisable, llegada = null, peleadores = [], npcs = [] }) {
  const problemas = [];
  const ocupadas = new Set(npcs.map((n) => n.y * ancho + n.x));
  const libre = (x, y) => x >= 0 && y >= 0 && x < ancho && y < alto && !ocupadas.has(y * ancho + x) && pisable(x, y);
  const lados = (x, y) => [[x, y + 1], [x, y - 1], [x + 1, y], [x - 1, y]];
  // a dónde se llega caminando desde el barco
  const vistas = new Set();
  if (llegada) {
    if (!libre(llegada.x, llegada.y)) problemas.push(`Donde te deja el barco (${llegada.x},${llegada.y}) no se pisa: pinta ahí un muelle o suelo. Mientras tanto, el MARINERO de los puertos no sale (no tiene a dónde llevarte).`);
    else {
      const cola = [[llegada.x, llegada.y]];
      vistas.add(llegada.y * ancho + llegada.x);
      while (cola.length) {
        const [x, y] = cola.pop();
        for (const [a, b] of lados(x, y)) {
          if (!libre(a, b) || vistas.has(b * ancho + a)) continue;
          vistas.add(b * ancho + a);
          cola.push([a, b]);
        }
      }
    }
  }
  const sinCamino = vistas.size === 0; // sin llegada no se revisa a dónde se llega
  const llega = (x, y) => sinCamino || vistas.has(y * ancho + x);
  for (const p of peleadores) {
    if (!libre(p.x, p.y)) problemas.push(`${p.nombre}: donde se para un peleador (${p.x},${p.y}) no se pisa.`);
    else if (!llega(p.x, p.y)) problemas.push(`${p.nombre}: no se llega caminando desde el barco a (${p.x},${p.y}).`);
  }
  for (const n of npcs) {
    const junto = lados(n.x, n.y).filter(([x, y]) => libre(x, y));
    const a = ELLAS.has(n.nombre) ? `A la ${n.nombre}` : `Al ${n.nombre}`;
    if (!junto.length) problemas.push(`${a} (${n.x},${n.y}) no se le puede hablar: ninguna casilla a su lado se pisa.`);
    else if (!junto.some(([x, y]) => llega(x, y))) problemas.push(`${a} (${n.x},${n.y}) no se llega caminando desde el barco.`);
  }
  return problemas;
}

const ELLAS = new Set(['ENFERMERA', 'RECEPCIONISTA']);

// El nombre de un NPC del mapa de la isla (por su marca para el servidor)
export function nombreNpc(n) {
  if (n?.enfermera) return 'ENFERMERA';
  return { recepcion: 'RECEPCIONISTA', arbitro: 'ÁRBITRO', barco: 'MARINERO' }[n?.coliseo] ?? 'NPC';
}
