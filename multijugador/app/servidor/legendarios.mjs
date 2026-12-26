// Los legendarios que esperan parados en los mapas. En la ROM cada uno tiene una función que mira tu equipo al entrar a su
// mapa: si se cumple lo que pide, ahí está; si no, no se ve. Son actores de la historia (historia/<región>.json) con
// `pide`, y su escena empieza la pelea.
//
//   tipos    [15]          todos los de tu equipo tienen alguno de esos tipos (puro: los dos tipos son ese)
//   gen      [387, 493]    todos son de esos números de la Pokédex Nacional
//   delante  [243, 244]    los primeros de tu equipo son esas especies, en orden (de ellos no se miran los tipos)
//   mov      236           todos saben ese movimiento
//   lista    "fosil"       todos son de esa lista
//   habilidad 302, objetos [811, 817]   todos tienen esa habilidad y llevan uno de esos objetos
//   dinero   999999        llevas al menos eso (la ROM pide 1000000, más de lo que cabe aquí)
//   solo     100           llevas un solo POKéMON, de ese nivel o más
//   tras     ["zapdos"]    ya atrapaste o venciste a esos legendarios
// Salvo con `solo`, siempre hace falta llevar cinco o más.
const MINIMO = 5;

const entre = (...r) => (n) => r.some(([a, b = a]) => n >= a && n <= b);
// Las listas de la ROM, con su número de especie
export const LISTAS = {
  fosil: entre([138, 142], [345, 348], [408, 411], [564, 567], [696, 699], [880, 883], [911]),
  legendario: entre([144, 146], [150, 151], [243, 245], [249, 251], [377, 386], [480, 494], [638, 649], [716, 721], [772, 773], [785, 809],
    [888, 898], [1213], [1330, 1333], [1336, 1339], [1357, 1360], [1373, 1378]),
  klink: entre([599, 601]),
  carbink: entre([703]),
  pasado: entre([1313, 1318], [1334], [1336], [1338], [1373, 1374]),
  futuro: entre([1319, 1324], [1335], [1337], [1339], [1375, 1376]),
};

export function cumple(j, pide, datos, visto = () => false) {
  const equipo = j.equipo ?? [];
  if ((pide.tras ?? []).some((id) => !visto(id))) return false;
  if (pide.dinero && !((j.dinero ?? 0) >= pide.dinero)) return false;
  if (pide.solo ? equipo.length !== 1 || equipo[0].nivel < pide.solo : equipo.length < MINIMO) return false;
  const delante = pide.delante ?? [];
  if (delante.some((sp, k) => equipo[k]?.especie !== sp)) return false;
  return equipo.slice(delante.length).every((p) => {
    const e = datos.especie(p.especie);
    if (!e) return false;
    if (pide.tipos && !(pide.puro ? e.t.every((t) => pide.tipos.includes(t)) : e.t.some((t) => pide.tipos.includes(t)))) return false;
    if (pide.gen && !(e.num >= pide.gen[0] && e.num <= pide.gen[1])) return false;
    if (pide.mov && !p.movimientos.some((m) => (typeof m === 'object' ? m?.id : m) === pide.mov)) return false;
    if (pide.lista && !LISTAS[pide.lista]?.(p.especie)) return false;
    if (pide.habilidad && e.h[p.habilidad] !== pide.habilidad) return false;
    return !pide.objetos || pide.objetos.includes(p.objeto);
  });
}

export class Legendarios {
  constructor(historia) {
    this.h = historia;
    this.mapas = new Map(); // mapa -> [actor]
    for (const [id, a] of Object.entries(historia.actores)) {
      if (!a.pide) continue;
      if (!this.mapas.has(a.mapa)) this.mapas.set(a.mapa, []);
      this.mapas.get(a.mapa).push(id);
    }
  }

  // Al entrar a un mapa: a quién dejas salir con el equipo que llevas
  alLlegar(j) {
    const antes = j.legendarios?.size ?? 0;
    j.legendarios = new Set((this.mapas.get(j.mapa) ?? []).filter((id) => cumple(j, this.h.actores[id].pide, this.h.datos, (k) => this.h.hecho(j, `e:${k}`))));
    if (antes || j.legendarios.size) this.h.enviarEstado(j);
  }

  esta(j, actor) { return j.legendarios?.has(actor) === true; }

  // Huyó (tú o él): no vuelve a salir hasta que entres otra vez
  seFue(j, actor) { if (j.legendarios?.delete(actor)) this.h.enviarEstado(j); }
}
