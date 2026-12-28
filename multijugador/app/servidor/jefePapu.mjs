import { randomInt } from 'node:crypto';
import { T } from './combate/datos.mjs';
import { MAX_EQUIPO, puedePelear } from './combate/pokemon.mjs';
import { MAX_CAJA } from './historia.mjs';
import { MAX_DINERO } from './mochila.mjs';
import { esLegendario } from './tiendaPk.mjs';

export const ESPERA_PAPU = 12 * 60 * 60 * 1000;
const EVENTOS = [
  ['Mystic Ticket', 249], ['Mystic Ticket', 250], ['Aurora Ticket', 386],
  ['Eon Ticket', 380], ['Eon Ticket', 381],
];
const cabePokemon = j => j.equipo.length < MAX_EQUIPO || (j.caja?.length ?? 0) < MAX_CAJA;

// El rival se valida como un equipo normal antes de aplicar el nivel exclusivo de este combate.
export function equipoPapu(d) {
  const especial = [4, 0, 0, 252, 0, 252], fisico = [4, 252, 0, 0, 0, 252];
  const pk = (especie, objeto, habilidad, naturaleza, evs, movs) => ({
    especie, nivel: 100, objeto: d.idObj(objeto), habilidad, naturaleza, evs,
    ivs: [31,31,31,31,31,31], movimientos: movs.map(m => d.idMov(m)),
  });
  return {
    nombre: 'Jefe Papu', intro: '¡A ver qué aprendiste en los ocho gimnasios!', trucos: { 1: 'mega' },
    sets: [
      pk(1237, 'Assault Vest', 0, 15, [252,0,4,252,0,0], ['Flash Cannon','Dragon Pulse','Flamethrower','Thunderbolt']),
      pk(445, 'Garchompite', 2, 13, fisico, ['Earthquake','Dragon Claw','Stone Edge','Iron Head']),
      { ...pk(321, 'Leftovers', 0, 15, [252,0,0,252,4,0], ['Water Spout','Surf','Ice Beam','Earthquake']), shiny: true },
      pk(635, 'Life Orb', 0, 10, especial, ['Dark Pulse','Dragon Pulse','Flash Cannon','Flamethrower']),
      pk(598, 'Rocky Helmet', 0, 7, [252,4,252,0,0,0], ['Power Whip','Gyro Ball','Body Press','Knock Off']),
      pk(149, 'Lum Berry', 2, 3, fisico, ['Extreme Speed','Dragon Claw','Fire Punch','Earthquake']),
    ],
  };
}

export function premioPapu(h, j, primera, azar = randomInt) {
  const d = h.datos;
  if (primera) {
    const disponibles = EVENTOS.filter(([en]) => !j.mochila.has(d.idObj(en)));
    const lista = disponibles.length ? disponibles : EVENTOS;
    const [en, sp] = lista[azar(lista.length)];
    return { obj: d.idObj(en), n: 1, sp };
  }
  const tipo = azar(4);
  if (tipo === 3) {
    // Solo piedras equipables que el motor reconoce para una especie de tipo Dragón.
    const piedras = new Set();
    for (const e of d.especies) {
      if (!e?.sel || !e.t.includes(T.DRAGON)) continue;
      for (const [modo, , obj] of e.fc ?? []) {
        if (modo === 11 && d.equipablesSet.has(obj)) piedras.add(obj);
      }
    }
    if (piedras.size) return { obj: [...piedras][azar(piedras.size)], n: 1 };
  }
  if (tipo === 1) return { obj: d.idObj('Rare Candy'), n: 5 + azar(5) };
  if (tipo === 2) return { obj: d.idObj('Big Nugget'), n: 2 + azar(9) };
  const dragones = d.especies.flatMap((e, sp) => e?.sel && e.t.includes(T.DRAGON) && !esLegendario(e.num) ? [sp] : []);
  let set;
  while (dragones.length && !set) {
    const [sp] = dragones.splice(azar(dragones.length), 1);
    set = h.prepararPokemon(sp, 50);
  }
  if (!set) return { obj: d.idObj('Rare Candy'), n: 5 + azar(5) };
  const indices = [0,1,2,3,4,5];
  for (let k = 0; k < 3; k++) set.ivs[indices.splice(azar(indices.length), 1)[0]] = 31;
  return { set };
}

// Se guarda el sorteo hasta poder entregar el premio entero. Nunca reemplazar una casilla llena.
function entregar(h, j) {
  const r = j.cuenta.jefePapu, mo = h.juego.mochila, p = r.premio, textos = [];
  if (r.dinero) {
    const pago = Math.min(r.dinero, MAX_DINERO - j.dinero);
    j.dinero += pago;
    r.dinero -= pago;
    if (pago) textos.push(`¡Recibiste ${pago} $!`);
    if (r.dinero) textos.push(`Te guardo ${r.dinero} $ hasta que tengas espacio.`);
  }
  if (p?.set) {
    if (cabePokemon(j)) {
      delete r.premio;
      const lugar = j.equipo.length < MAX_EQUIPO ? 'equipo' : 'PC';
      h.entregarPokemon(j, p.set);
      textos.push(`¡${h.datos.nombreEspecie(p.set.especie)} llegó a tu ${lugar}! Tiene al menos 3 IV perfectos.`);
    } else textos.push('Tu equipo y la PC están llenos. Haz espacio y vuelve por tu dragón.');
  } else if (p) {
    const propio = p.sp && j.mochila.has(p.obj);
    if (propio || mo.cabe(j, p.obj, p.n)) {
      delete r.premio;
      if (!propio) mo.sumar(j, p.obj, p.n);
      if (p.sp) {
        r.ticket = { obj: p.obj, sp: p.sp, propio: Boolean(propio) };
        textos.push(`¡${mo.nombre(p.obj)} para el evento de ${h.datos.nombreEspecie(p.sp)}! Habla conmigo para canjearlo.`);
      } else textos.push(`¡Recibiste ${p.n} × ${mo.nombre(p.obj)}!`);
    } else textos.push('Haz espacio en la MOCHILA y vuelve a reclamar tu premio.');
  }
  mo.guardar(j);
  mo.enviar(j, '');
  return textos;
}

export function hablarPapu(h, j, i) {
  const decir = texto => h.dialogo(j, ['Jefe Papu: ' + texto]);
  if (!h.activa(j) || h.juego.entrenadores.medallas(j).length < 8) return decir('Vuelve cuando tengas las ocho medallas de Hoenn.');
  if (j.trato || j.partida || j.concurso) return decir('Termina lo que estás haciendo y vuelve.');
  const r = j.cuenta.jefePapu;
  const textos = r?.premio || r?.dinero ? entregar(h, j) : [];
  const falta = Math.ceil(((r?.hasta ?? 0) - Date.now()) / 60000);
  const opciones = [], acciones = [];
  if (r?.ticket) {
    textos.push(`Tu ticket abre un encuentro con ${h.datos.nombreEspecie(r.ticket.sp)} de nivel 70. Se consume al capturarlo.`);
    opciones.push('CANJEAR TICKET');
    acciones.push('ticket');
  }
  if (falta > 0) textos.push(`Jefe Papu: Vuelve en ${Math.floor(falta / 60)} h ${falta % 60} min para la revancha.`);
  else if (!r?.premio && !r?.dinero) {
    textos.push('Jefe Papu: Mis seis Pokémon son de nivel 120. ¿Te atreves a retarme?');
    opciones.push('COMBATIR');
    acciones.push('reto');
  }
  if (!opciones.length) return h.dialogo(j, textos);
  opciones.push('SALIR');
  j.historiaEspera = { tipo: 'papu', i, acciones, mapa: j.mapa, hasta: Date.now() + 120000 };
  h.dialogo(j, textos, { opciones, seguir: true });
}

export function responderPapu(h, j, e, opcion) {
  if (!Number.isInteger(opcion) || !e.acciones[opcion] || j.trato || j.concurso || j.partida || !h.activa(j)
    || !h.juego.npcs.hablar(j, e.i) || h.juego.entrenadores.medallas(j).length < 8) return;
  if (!puedePelear(j.equipo)) return h.dialogo(j, ['Jefe Papu: Cura a tu equipo antes de luchar.']);
  const r = j.cuenta.jefePapu;
  if (e.acciones[opcion] === 'ticket') {
    const t = r?.ticket;
    if (!t || !j.mochila.has(t.obj)) return;
    if (!cabePokemon(j)) return h.dialogo(j, ['Haz espacio en tu equipo o en la PC antes de canjear el ticket.']);
    if (!t.set) {
      t.set = h.prepararPokemon(t.sp, 70);
      h.juego.peleas.tirarShiny(j, t.set);
      h.juego.cuentas.guardar();
    }
    return h.juego.peleas.empezarFijo(j, t.set, null, null, { ticketPapu: t.sp });
  }
  if (r?.hasta > Date.now() || r?.premio || r?.dinero) return;
  h.juego.peleas.empezarEntrenador(j, equipoPapu(h.datos), null, { jefePapu: true, npc: { personaje: 'papuha' } });
}

export function finPapu(h, j, pelea) {
  const r = j.cuenta.jefePapu;
  if (pelea.ticketPapu && r?.ticket?.sp === pelea.ticketPapu && pelea.b.resultado === 'captura') {
    const mo = h.juego.mochila;
    if (!r.ticket.propio) mo.quitar(j, r.ticket.obj, 1);
    delete r.ticket;
    mo.guardar(j);
    mo.enviar(j, '');
  }
  if (!pelea.jefePapu || pelea.b.resultado !== 'debilitados' || r?.hasta > Date.now()) return;
  const premio = premioPapu(h, j, !r);
  j.cuenta.jefePapu = { ...r, hasta: Date.now() + ESPERA_PAPU, dinero: 20000, premio };
  h.dialogo(j, ['Jefe Papu: ¡Bien jugado! En 12 horas nos volvemos a ver.', ...entregar(h, j)]);
}
