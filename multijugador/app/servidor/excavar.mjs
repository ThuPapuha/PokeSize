import { randomInt } from 'node:crypto';
import { Azar } from './combate/pokemon.mjs';
import { DIRECCIONES } from '../publico/reglas.js';

// Mil resultados equiprobables. Un solo objeto por montículo.
const BOTIN = [
  [400, ['Stardust']], [200, ['Nugget']],
  [200, ['Sitrus Berry', 'Lum Berry']],
  [50, ['White Herb', 'Mental Herb', 'Quick Claw', 'Scope Lens', 'Muscle Band', 'Wise Glasses', 'Expert Belt']],
  [40, ['Exp. Candy XS']], [35, ['Exp. Candy S']], [25, ['Exp. Candy M']],
  [15, ['Exp. Candy L']], [5, ['Exp. Candy XL']], [30, ['Rare Candy']],
];

export function desenterrar(azar = randomInt) {
  let n = azar(1000);
  for (const [peso, nombres] of BOTIN) {
    if (n < peso) return nombres[azar(nombres.length)];
    n -= peso;
  }
  throw new Error('Tabla de excavación incompleta');
}

const zonas = /^(Ruta \d+|Bosque|Cueva|Monte|Túnel|Calle Victoria|Senda|Cataratas|Islas Espuma|Islas Remolino|Camino Candente|Mt\.|Desierto)\b/i;
const pasos = Object.values(DIRECCIONES);

// Sitios estables tras reiniciar. Solo suelo firme conectado con un acceso del mapa.
export function ubicaciones(m, objetos) {
  if (!m || !zonas.test(m.nombre) || m.interior || !m.encuentros || (m.acertijo && m.acertijo.tipo !== 'bases') || m.rocas || m.giros) return [];
  const w = m.ancho, h = m.alto, indice = (x, y) => y * w + x;
  const evitar = new Set([...objetos?.bolas.keys() ?? [], ...objetos?.arboles.keys() ?? [], ...objetos?.ocultos.keys() ?? []]);
  for (const [x, y] of m.acertijo?.mira ?? []) evitar.add(indice(x, y));
  const entradas = new Set();
  for (const n of [...m.npcs, ...m.carteles, ...m.warps ?? []]) if (n) evitar.add(indice(n.x, n.y));
  for (const p of m.warps ?? []) if (p?.a) {
    for (const [dx, dy] of pasos) if (p.x + dx >= 0 && p.x + dx < w) entradas.add(indice(p.x + dx, p.y + dy));
  }
  for (const { dir } of m.conexiones) {
    if (dir === 1 || dir === 2) for (let x = 0; x < w; x++) entradas.add(indice(x, dir === 1 ? h - 1 : 0));
    if (dir === 3 || dir === 4) for (let y = 0; y < h; y++) entradas.add(indice(dir === 3 ? 0 : w - 1, y));
  }
  const libre = k => m.celdas[k] >= 2 && m.celdas[k] < 15 && !evitar.has(k) && !m.puertasSet.has(k)
    && !m.mostradoresSet.has(k) && !m.empujeMap.has(k) && !m.saltosMap.has(k) && !m.biciMap.has(k);
  const cola = [...entradas].filter(libre), vistos = new Set(cola), candidatos = [];
  for (let i = 0; i < cola.length; i++) {
    const k = cola[i], x = k % w, y = Math.floor(k / w);
    let lados = 0;
    for (const [dx, dy] of pasos) {
      const a = indice(x + dx, y + dy);
      if (x + dx < 0 || x + dx >= w || m.celdas[a] !== m.celdas[k] || !libre(a)) continue;
      if (!vistos.has(a)) { vistos.add(a); cola.push(a); }
      if (!m.hierbaSet.has(a)) lados++;
    }
    if (x > 1 && y > 1 && x < w - 2 && y < h - 2 && lados >= 2 && !m.hierbaSet.has(k) && !entradas.has(k))
      candidatos.push([x, y]);
  }
  const [grupo, numero] = m.id.split('.').map(Number);
  const azar = new Azar(137 + grupo * 65536 + numero), puntos = [];
  const cantidad = Math.min(3, Math.ceil(candidatos.length / 160));
  while (candidatos.length && puntos.length < cantidad) {
    const [x, y] = candidatos.splice(azar.entero(candidatos.length), 1)[0];
    if (puntos.every(([a, b]) => Math.abs(x - a) + Math.abs(y - b) >= 12)) puntos.push([x, y]);
  }
  return puntos;
}
