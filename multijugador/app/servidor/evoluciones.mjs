// Las evoluciones, con las condiciones de la ROM (su tabla trae el método, el parámetro y a qué evoluciona).
// Las que pasan al subir de nivel (en una pelea o con un CARAMELO RARO) se preguntan: el servidor avisa y el jugador
// deja que evolucione o la cancela, como con B en el juego. Si la cancela (o se va sin contestar) se le vuelve a
// preguntar al subir otro nivel. Con una PIEDRA ETERNA no se pregunta. Las de piedra u objeto se usan desde la mochila
// (`porObjeto`) y las de intercambio pasan al recibirlo (`porIntercambio`).
//   servidor -> navegador   { t: 'evolucion', clave, de, a, shiny?, nombre, nuevo };  { t: 'evoluciono', ...lo mismo }
//   navegador -> servidor   { t: 'evolucionar', clave, si }
import { calcularStats, generoDe, validarEquipo, MAX_EQUIPO } from './combate/pokemon.mjs';
import { MAX_CAJA } from './historia.mjs';
import { climaDe } from '../publico/clima.js';

export const PIEDRA_ETERNA = 'Everstone';
const MAX_PENDIENTES = 12;
const SINIESTRO = 17; // tipo
const RARA = 0.2; // las formas raras de MAUSHOLD y DUDUNSPARCE
const NIVEL_SIN_MAESTRO = 40; // el movimiento que piden no lo enseña nadie aquí (BRAMIDO DRAGÓN): basta con este nivel
const DE_LLUVIA = new Set(['lluvia', 'tormenta', 'diluvio']);
// Naturalezas de TOXTRICITY aguda (las demás, la grave)
const AGUDAS = new Set([0, 2, 3, 4, 6, 8, 9, 11, 13, 14, 19, 22, 24]);

const alNivel = (q, x) => q.s.nivel >= x;
const deAtaque = (q) => {
  const { at, df } = calcularStats(q.e.b, q.s.nivel, q.s.ivs, q.s.evs, q.s.naturaleza);
  return Math.sign(at - df);
};
const sexo = (q) => generoDe(q.e, q.s);
const sabe = (q, mov) => q.s.movimientos.includes(mov) || (q.s.nivel >= NIVEL_SIN_MAESTRO && !seEnsena(q.datos, q.s.especie, mov));
const seEnsena = (datos, sp, mov) => datos.reglas.mtDeMov.has(mov) || datos.reglas.linea(sp).some((x) => datos.reglas.porNivel(x).some(([m]) => m === mov));

// Al subir de nivel: método -> (q, parámetro) => ¿ya puede? q: { datos, s, e (su especie), equipo, clima, azar }
const AL_SUBIR = {
  4: alNivel,
  8: (q, x) => alNivel(q, x) && deAtaque(q) > 0, // HITMONLEE: más ATAQUE que DEFENSA
  9: (q, x) => alNivel(q, x) && deAtaque(q) === 0, // HITMONTOP: iguales
  10: (q, x) => alNivel(q, x) && deAtaque(q) < 0, // HITMONCHAN: más DEFENSA
  13: alNivel, // NINJASK (y deja un SHEDINJA: el método 14, ver mensaje)
  16: (q, x) => alNivel(q, x) && sexo(q) === '♀',
  17: (q, x) => alNivel(q, x) && sexo(q) === '♂',
  23: sabe, // sabiendo un movimiento
  28: (q, x) => alNivel(q, x) && DE_LLUVIA.has(q.clima),
  29: (q, x) => q.equipo.some((o) => o !== q.s && mismoNumero(q.datos, o.especie, x)), // con ese POKéMON en el equipo
  30: (q, x) => alNivel(q, x) && q.equipo.some((o) => o !== q.s && q.datos.especie(o.especie)?.t.includes(SINIESTRO)),
  33: (q, x) => alNivel(q, x) && AGUDAS.has(q.s.naturaleza),
  34: (q, x) => alNivel(q, x) && !AGUDAS.has(q.s.naturaleza),
  41: (q, x) => q.s.objeto === x, // llevando un objeto (que se gasta)
  42: (q, x) => alNivel(q, x) && q.clima === 'niebla',
  43: (q, x) => alNivel(q, x) && q.azar() < RARA,
  44: (q, x) => sabe(q, x) && q.azar() < RARA,
};
const PIDE_LLEVAR = 41;

// Con un objeto de la mochila: método -> (datos, especie, set) => ¿le sirve?
const CON_OBJETO = { 7: () => true, 26: (e, s) => generoDe(e, s) === '♂', 27: (e, s) => generoDe(e, s) === '♀', 41: () => true };

const mismoNumero = (datos, a, b) => a === b || (datos.especie(a)?.num !== undefined && datos.especie(a).num === datos.especie(b)?.num);
const evosDe = (datos, sp) => (datos.especie(sp)?.ev ?? []).filter(([, , destino]) => datos.especie(destino)?.sel);

// La evolución ([método, parámetro, destino]) que le toca ahora al subir de nivel, o null. Si cumple varias, la última de
// su lista, como en la ROM (así salen las formas raras).
function alSubir(datos, s, { equipo = [s], clima = null, azar = Math.random } = {}) {
  if (s.objeto && s.objeto === datos.idObj(PIEDRA_ETERNA)) return null;
  const q = { datos, s, e: datos.especie(s.especie), equipo, clima, azar };
  return evosDe(datos, s.especie).filter(([metodo, x]) => AL_SUBIR[metodo]?.(q, x)).at(-1) ?? null;
}

// A qué evoluciona ese Pokémon con el nivel que ya tiene (0 = a nada). donde: { equipo, clima, azar }
export const evolucionPorNivel = (datos, s, donde) => alSubir(datos, s, donde)?.[2] ?? 0;

// A qué evoluciona si le das a usar ese objeto (0 = a nada)
export function porObjeto(datos, s, id) {
  const e = datos.especie(s.especie);
  return evosDe(datos, s.especie).find(([metodo, obj]) => obj === id && CON_OBJETO[metodo]?.(e, s))?.[2] ?? 0;
}

// Los objetos que hacen evolucionar a alguien
export function evolutivos(datos) {
  return datos.evolutivos ??= new Set(datos.especies.flatMap((e) => (e?.ev ?? []).filter(([metodo]) => metodo in CON_OBJETO).map(([, obj]) => obj)));
}

// Al recibirlo en un intercambio: { a, objeto (el que le queda) } o null. aCambio: el Pokémon que se dio por él
export function porIntercambio(datos, s, aCambio = null) {
  const evo = evosDe(datos, s.especie).find(([metodo, x]) => metodo === 5 || (metodo === 6 && x === s.objeto)
    || (metodo === 31 && aCambio && mismoNumero(datos, aCambio.especie, x)));
  return evo ? { a: evo[2], objeto: evo[0] === 6 ? 0 : s.objeto } : null;
}

// El mismo Pokémon aunque cambie de lugar en el equipo, de nivel o de movimientos
const firma = (s) => `${s.especie}|${s.naturaleza}|${s.ivs.join(',')}`;

export class Evoluciones {
  constructor(juego, datos, azar = Math.random) { this.juego = juego; this.datos = datos; this.azar = azar; }

  // El clima de donde está (el del mapa o el que le pone la historia)
  clima(j) { return climaDe(this.juego.mapaDe?.(j), this.juego.historiaDe(j)?.climas?.(j)); }

  // El Pokémon i de tu equipo acaba de subir de nivel: si ya puede evolucionar, se pregunta. true si se preguntó
  ofrecer(j, i) {
    const s = j.equipo?.[i], evo = s ? alSubir(this.datos, s, { equipo: j.equipo, clima: this.clima(j), azar: this.azar }) : null;
    if (!evo) return false;
    j.evoluciones ??= new Map();
    if (j.evoluciones.size >= MAX_PENDIENTES) j.evoluciones.delete(j.evoluciones.keys().next().value);
    const clave = j.evolucionSig = (j.evolucionSig ?? 0) + 1;
    j.evoluciones.set(clave, { firma: firma(s), a: evo[2], gasta: evo[0] === PIDE_LLEVAR ? evo[1] : 0 });
    this.juego.enviar(j, { t: 'evolucion', clave, ...this.quien(s, evo[2]) });
    return true;
  }

  quien(s, a) {
    return { de: s.especie, a, ...(s.shiny ? { shiny: true } : {}), nombre: this.datos.nombreEspecie(s.especie), nuevo: this.datos.nombreEspecie(a) };
  }

  mensaje(j, m) {
    const p = j.evoluciones?.get(m.clave);
    if (!p) return undefined;
    if (m.si !== true) { j.evoluciones.delete(m.clave); return undefined; }
    if (j.pelea || j.trato) return this.juego.error(j, 'evolucion', 'Termina lo que estás haciendo antes de que evolucione.');
    j.evoluciones.delete(m.clave);
    // las condiciones ya se vieron al subir de nivel: aquí solo que siga contigo y que no le hayas quitado (o puesto) algo
    const i = j.equipo.findIndex((s) => firma(s) === p.firma), s = j.equipo[i];
    if (!s || (s.objeto && s.objeto === this.datos.idObj(PIEDRA_ETERNA)) || (p.gasta && s.objeto !== p.gasta)) return this.juego.error(j, 'evolucion', 'Ese POKéMON ya no puede evolucionar.');
    const equipo = [...j.equipo];
    equipo[i] = this.juego.mochila.evolucionado(p.gasta ? { ...s, objeto: 0 } : s, p.a);
    const r = validarEquipo(this.datos, equipo);
    if (r.error) return this.juego.error(j, 'evolucion', 'Ese POKéMON no puede evolucionar ahora.');
    j.equipo = r.equipo;
    const muda = this.muda(j, s);
    this.juego.historiaDe(j)?.guardarEquipo(j);
    this.juego.social?.atrapar(j, muda ? [p.a, muda.especie] : [p.a]);
    this.juego.enviar(j, { t: 'equipo_ok', equipo: j.equipo, desde: 'evolucion', ...(muda ? { caja: j.caja } : {}) });
    if (muda) this.juego.enviar(j, { t: 'aviso', texto: `¡Un ${this.datos.nombreEspecie(muda.especie)} apareció en ${muda.enCaja ? 'tu CAJA' : 'tu equipo'}!` });
    return this.juego.enviar(j, { t: 'evoluciono', clave: m.clave, ...this.quien(s, p.a) });
  }

  // NINCADA deja además su muda (SHEDINJA, el método 14): al equipo o, si no cabe, a la caja. { especie, enCaja } o null
  muda(j, s) {
    const evo = evosDe(this.datos, s.especie).find(([metodo, nivel]) => metodo === 14 && nivel <= s.nivel);
    if (!evo) return null;
    const enCaja = j.equipo.length >= MAX_EQUIPO;
    if (enCaja && (j.caja?.length ?? 0) >= MAX_CAJA) return null;
    const { ps, pp, estado, ...sano } = s;
    const set = validarEquipo(this.datos, [this.juego.mochila.evolucionado({ ...sano, objeto: 0 }, evo[2])]).equipo?.[0];
    if (!set) return null;
    if (enCaja) j.caja = [...(j.caja ?? []), set];
    else j.equipo = [...j.equipo, set];
    return { especie: evo[2], enCaja };
  }
}
