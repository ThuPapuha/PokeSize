// Los legendarios que esperan parados en los mapas. En la ROM cada uno tiene una función que mira tu equipo al entrar a su
// mapa: si se cumple lo que pide, ahí está; si no, no se ve. Son actores de la historia (historia/<región>.json) con
// `pide`, y su escena empieza la pelea.
//
// De todo el equipo:
//   cuantos  6             llevas al menos esos (si no lo dice, cinco; con `solo`, uno)
//   solo     100           llevas un solo POKéMON, de ese nivel o más
//   dinero   999999        llevas al menos eso (la ROM pide 1000000, más de lo que cabe aquí)
//   lleva    290           tienes ese objeto en la bolsa, o alguno lo lleva puesto
//   tras     ["zapdos"]    ya viste esas escenas: atrapaste o venciste a esos legendarios ("t:clave": a ese entrenador)
//   distintos "especie"    sin repetir especie (o "objeto", o "tera": su teratipo)
//   misma    true          todos los que se miran son de la misma especie
//   cubre    [12, 11]      entre todos están esos tipos; ambos: alguno tiene los dos a la vez
//   cubreAtaques true      entre todos saben un movimiento de cada tipo
//   alguno   { … }         llevas uno que lo cumple (vale todo lo de "cada uno")
//   juntos   [1357, 1358]  llevas a todos esos, en el orden que sea
// De los que van delante (de ellos no se mira lo de "cada uno"):
//   delante  [243, 244]    los primeros son esas especies, en orden
//   pareja   [[888, 288], [889, 289]]   los dos primeros son esos, en cualquier orden (y llevan ese objeto, si lo dice)
//   aparte   1             cuántos se saltan sin ser de una especie fija
//   primero  { … }         lo que cumple el primero (vale todo lo de "cada uno")
//   primeros [3, { … }]    lo mismo, para los tres primeros
//   primeroEs "lento"      es más lento que todos los demás (o "rapido")
//   ultimo   { … }         lo que cumple el último, que también se salta
// De cada uno de los demás (ver casa()):
//   especies, lista, gen, tipos (puro), cruce, color, basica, gigamax, nivel, sexo, naturaleza, mas, destaca, peor,
//   mov, algunMov, bandera, ataques (clase), concurso, habilidad, objetos, bolsillo
import { calcularStats, efectoNaturaleza, STATS } from '../publico/crecimiento.js';
import { GIGAMAX } from './combate/datos.mjs';
import { generoDe } from './combate/pokemon.mjs';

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
  regi: entre([377, 379], [894, 895]),
  artificial: entre([137], [150], [233], [343, 344], [351], [474], [622, 623], [649], [772, 773], [801]),
  luna: entre([31], [34], [36], [40], [197], [301], [518], [792], [1361]),
  cosmog: entre([789, 792]),
  mitico: entre([151], [251], [385, 386], [489, 494], [647, 649], [719, 721], [801, 802], [807, 809], [893], [1378]),
  ultraente: entre([793, 799], [804, 806]),
};

const movsDe = (p) => p.movimientos.map((m) => (typeof m === 'object' ? m?.id : m)).filter(Boolean);
// A qué especies se llega evolucionando (las demás son la primera de su línea)
const evolucionadas = new WeakMap();
function esBasica(datos, sp) {
  if (!evolucionadas.has(datos)) evolucionadas.set(datos, new Set(datos.especies.flatMap((e) => (e?.ev ?? []).map(([, , destino]) => destino))));
  return datos.especie(sp).evo === 1 && !evolucionadas.get(datos).has(sp);
}

// ¿Este POKéMON es como dice f? naturaleza: "neutra", "ofensiva" (sube un ataque o la velocidad y baja una defensa) o
// "defensiva" (al revés); cruce: [8, 10], es de uno de esos tipos y sabe un movimiento del otro; mas: ["at", "ae"], su ataque es mayor que su ataque especial; destaca: "at", es su característica más alta (sin los PS); peor: la más baja (sin PS ni velocidad);
// concurso: sus cuatro movimientos son de esa categoría; bandera: sabe uno con esa bandera (BANDERA, en datos.mjs)
export function casa(p, f, datos) {
  const e = p && datos.especie(p.especie);
  if (!e) return false;
  const tipo = (t) => f.tipos.includes(t);
  if (f.especies && !f.especies.includes(p.especie)) return false;
  if (f.lista && !LISTAS[f.lista]?.(p.especie)) return false;
  if (f.gen && !(e.num >= f.gen[0] && e.num <= f.gen[1])) return false;
  if (f.tipos && !(f.puro ? e.t.every(tipo) : e.t.some(tipo))) return false;
  if (f.color !== undefined && e.co !== f.color) return false;
  if (f.basica && !esBasica(datos, p.especie)) return false;
  if (f.gigamax && !GIGAMAX[e.n]) return false;
  if (f.nivel && !(p.nivel >= f.nivel)) return false;
  if (f.sexo && generoDe(e, p) !== (f.sexo === 'f' ? '♀' : '♂')) return false;
  if (f.naturaleza) {
    const n = efectoNaturaleza(p.naturaleza ?? 0);
    const [sube, baja] = f.naturaleza === 'defensiva' ? ['baja', 'sube'] : ['sube', 'baja'];
    if (f.naturaleza === 'neutra' ? n : !(n && [1, 3, 5].includes(n[sube]) && [2, 4].includes(n[baja]))) return false;
  }
  if (f.mas || f.destaca || f.peor) {
    const st = calcularStats(e.b, p.nivel, p.ivs, p.evs, p.naturaleza);
    if (f.mas && !(st[f.mas[0]] > st[f.mas[1]])) return false;
    if (f.destaca && !STATS.every((s) => s === 'ps' || s === f.destaca || st[f.destaca] > st[s])) return false;
    if (f.peor && !['at', 'df', 'ae', 'de'].every((s) => s === f.peor || st[f.peor] < st[s])) return false;
  }
  const movs = movsDe(p);
  if (f.mov && !movs.includes(f.mov)) return false;
  if (f.algunMov && !f.algunMov.some((m) => movs.includes(m))) return false;
  if (f.bandera && !movs.some((m) => (datos.mov(m)?.f ?? 0) & f.bandera)) return false;
  if (f.ataques && !f.ataques.every((t) => movs.some((m) => { const q = datos.mov(m); return q?.t === t && (f.clase === undefined || q.c === f.clase); }))) return false;
  if (f.cruce && ![f.cruce, [...f.cruce].reverse()].some(([a, b]) => e.t.includes(a) && movs.some((m) => datos.mov(m)?.t === b))) return false;
  if (f.concurso !== undefined && !(movs.length === 4 && movs.every((m) => datos.mov(m)?.k === f.concurso))) return false;
  if (f.habilidad && e.h[p.habilidad ?? 0] !== f.habilidad) return false;
  if (f.objetos && !f.objetos.includes(p.objeto)) return false;
  return !f.bolsillo || Boolean(p.objeto) && datos.bolsillo(p.objeto) === f.bolsillo;
}

export function cumple(j, pide, datos, visto = () => false) {
  const equipo = j.equipo ?? [], n = equipo.length;
  if ((pide.tras ?? []).some((id) => !visto(id))) return false;
  if (pide.dinero && !((j.dinero ?? 0) >= pide.dinero)) return false;
  if (pide.lleva && !(j.mochila?.get?.(pide.lleva) > 0 || equipo.some((p) => p.objeto === pide.lleva))) return false;
  if (pide.solo ? n !== 1 || equipo[0].nivel < pide.solo : n < (pide.cuantos ?? MINIMO)) return false;
  // los de delante
  const delante = pide.delante ?? [], pareja = pide.pareja ?? [];
  if (delante.some((sp, k) => equipo[k]?.especie !== sp)) return false;
  const es = (p, [sp, objeto]) => datos.especie(p.especie)?.num === datos.especie(sp).num && (!objeto || p.objeto === objeto);
  if (pareja.length && ![[0, 1], [1, 0]].some(([a, b]) => es(equipo[0], pareja[a]) && es(equipo[1], pareja[b]))) return false;
  if (pide.primero && !casa(equipo[0], pide.primero, datos)) return false;
  if (pide.alguno && !equipo.some((p) => casa(p, pide.alguno, datos))) return false;
  if (pide.juntos?.some((sp) => !equipo.some((p) => p.especie === sp))) return false;
  if (pide.primeroEs) {
    const vel = (p) => { const e = datos.especie(p.especie); return e ? calcularStats(e.b, p.nivel, p.ivs, p.evs, p.naturaleza).ve : 0; }, [mia, ...otras] = equipo.map(vel);
    if (!otras.every((v) => (pide.primeroEs === 'lento' ? mia < v : mia > v))) return false;
  }
  if (pide.primeros && !equipo.slice(0, pide.primeros[0]).every((p) => casa(p, pide.primeros[1], datos))) return false;
  if (pide.ultimo && !casa(equipo[n - 1], pide.ultimo, datos)) return false;
  // cada uno de los demás
  const demas = equipo.slice(pide.aparte ?? Math.max(delante.length, pareja.length), pide.ultimo ? n - 1 : n);
  if (!demas.every((p) => casa(p, pide, datos))) return false;
  // y entre todos
  const especie = (p) => datos.especie(p.especie).num, tipos = (p) => datos.especie(p.especie).t;
  const cual = { especie, objeto: (p) => p.objeto || 0, tera: (p) => p.tera ?? tipos(p)[0] }[pide.distintos];
  if (cual && new Set(equipo.map(cual)).size < n) return false;
  if (pide.misma && new Set(demas.map(especie)).size > 1) return false;
  if (pide.cubre && !pide.cubre.every((t) => demas.some((p) => tipos(p).includes(t)))) return false;
  if (pide.ambos && !demas.some((p) => pide.tipos.every((t) => tipos(p).includes(t)))) return false;
  if (!pide.cubreAtaques) return true;
  const saben = new Set(equipo.flatMap((p) => movsDe(p).map((m) => datos.mov(m)?.t)));
  return Array.from({ length: 19 }, (_, t) => t).every((t) => t === 9 || saben.has(t)); // (el 9 no es un tipo)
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

  // ¿Se cumple con lo que llevas? (también lo usan las escenas con `pide`: el camión de CIUDAD CARMÍN, la cama)
  deja(j, pide) { return cumple(j, pide, this.h.datos, (k) => this.h.hecho(j, k.startsWith('t:') ? k : `e:${k}`)); }

  // Al entrar a un mapa: a quién dejas salir con el equipo que llevas
  alLlegar(j) {
    const antes = j.legendarios?.size ?? 0;
    j.legendarios = new Set((this.mapas.get(j.mapa) ?? []).filter((id) => this.deja(j, this.h.actores[id].pide)));
    if (antes || j.legendarios.size) this.h.enviarEstado(j);
  }

  esta(j, actor) { return j.legendarios?.has(actor) === true; }

  // Huyó (tú o él): no vuelve a salir hasta que entres otra vez
  seFue(j, actor) { if (j.legendarios?.delete(actor)) this.h.enviarEstado(j); }
}
