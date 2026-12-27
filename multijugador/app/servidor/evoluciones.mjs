// Las evoluciones por nivel se preguntan: al subir de nivel (en una pelea o con un CARAMELO RARO) el
// servidor avisa y el jugador deja que evolucione o la cancela, como con B en el juego. Si la cancela (o se va sin
// contestar) se le vuelve a preguntar al subir otro nivel. Con una PIEDRA ETERNA no se pregunta.
//   servidor -> navegador   { t: 'evolucion', clave, de, a, shiny?, nombre, nuevo };  { t: 'evoluciono', ...lo mismo }
//   navegador -> servidor   { t: 'evolucionar', clave, si }
import { validarEquipo } from './combate/pokemon.mjs';

export const PIEDRA_ETERNA = 'Everstone';
const POR_NIVEL = 4; // método 4 de la expansión
const MAX_PENDIENTES = 12;

// A qué evoluciona ese Pokémon con el nivel que ya tiene (0 = a nada)
export function evolucionPorNivel(datos, s) {
  if (s.objeto && s.objeto === datos.idObj(PIEDRA_ETERNA)) return 0;
  return (datos.especie(s.especie)?.ev ?? []).find(([metodo, nivel, destino]) => metodo === POR_NIVEL && nivel <= s.nivel && datos.especie(destino)?.sel)?.[2] ?? 0;
}

// El mismo Pokémon aunque cambie de lugar en el equipo, de nivel o de movimientos
const firma = (s) => `${s.especie}|${s.naturaleza}|${s.ivs.join(',')}`;

export class Evoluciones {
  constructor(juego, datos) { this.juego = juego; this.datos = datos; }

  // El Pokémon i de tu equipo acaba de subir de nivel: si ya puede evolucionar, se pregunta. true si se preguntó
  ofrecer(j, i) {
    const s = j.equipo?.[i], a = s ? evolucionPorNivel(this.datos, s) : 0;
    if (!a) return false;
    j.evoluciones ??= new Map();
    if (j.evoluciones.size >= MAX_PENDIENTES) j.evoluciones.delete(j.evoluciones.keys().next().value);
    const clave = j.evolucionSig = (j.evolucionSig ?? 0) + 1;
    j.evoluciones.set(clave, { firma: firma(s), a });
    this.juego.enviar(j, { t: 'evolucion', clave, ...this.quien(s, a) });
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
    const i = j.equipo.findIndex((s) => firma(s) === p.firma), s = j.equipo[i];
    if (!s || evolucionPorNivel(this.datos, s) !== p.a) return this.juego.error(j, 'evolucion', 'Ese POKéMON ya no puede evolucionar.');
    const equipo = [...j.equipo];
    equipo[i] = this.juego.mochila.evolucionado(s, p.a);
    const r = validarEquipo(this.datos, equipo);
    if (r.error) return this.juego.error(j, 'evolucion', 'Ese POKéMON no puede evolucionar ahora.');
    j.equipo = r.equipo;
    this.juego.historiaDe(j)?.guardarEquipo(j);
    this.juego.social?.atrapar(j, [p.a]);
    this.juego.enviar(j, { t: 'equipo_ok', equipo: j.equipo, desde: 'evolucion' });
    return this.juego.enviar(j, { t: 'evoluciono', clave: m.clave, ...this.quien(s, p.a) });
  }
}
