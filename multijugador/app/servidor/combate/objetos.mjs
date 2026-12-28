// Mochila en las peleas: Poké Balls (captura con la fórmula del juego, solo contra salvajes) y medicinas (también
// contra los entrenadores de la historia). Contra otro jugador no hay mochila, como en los combates por cable.
// Con cuenta, lo que hay es lo de tu mochila (lado.mochila: Map id -> cantidad, se gasta al usarlo); de invitado,
// de todo sin límite.
// También aquí: la experiencia, los EVs, los niveles, los movimientos nuevos y la evolución al ganar.
import { expGanada, sumarEvs, nivelPorExp, expParaNivel, NIVEL_MAX } from '../../publico/crecimiento.js';
import { ppMaximos } from '../../publico/movimientos.js';
import { curvaDe, aplicarEspecie, calcularStats, generoDe } from './pokemon.mjs';

// Poké Balls: multiplicador fijo o una regla
const BALLS = {
  'Poké Ball': 1, 'Great Ball': 1.5, 'Ultra Ball': 2, 'Master Ball': 'master',
  'Quick Ball': 'veloz', 'Timer Ball': 'turno', 'Net Ball': 'malla', 'Dusk Ball': 'ocaso',
  'Premier Ball': 1, 'Heal Ball': 1, 'Luxury Ball': 1, 'Friend Ball': 1, 'Cherish Ball': 1, 'Radiant Ball': 1, 'Safari Ball': 1.5, 'Sport Ball': 1.5,
  'Nest Ball': 'nido', 'Dive Ball': 'buceo', 'Repeat Ball': 'acopio', 'Level Ball': 'nivel', 'Lure Ball': 'cebo', 'Moon Ball': 'luna',
  'Love Ball': 'amor', 'Fast Ball': 'rapida', 'Heavy Ball': 'peso', 'Dream Ball': 'sueno', 'Beast Ball': 'ente',
};
// Las que solo se usan donde te las dan (servidor/safari.mjs)
const DE_JUEGO = ['Safari Ball', 'Sport Ball'];
const ULTRAENTES = new Set([793, 794, 795, 796, 797, 798, 799, 803, 804, 805, 806]);
// Medicinas (PS de la 7.ª generación en adelante). cura: true = cualquier problema de estado, o los que cura.
// Los objetos recios: qué EV dan de más
const RECIOS = { 'Power Weight': 0, 'Power Bracer': 1, 'Power Belt': 2, 'Power Lens': 3, 'Power Band': 4, 'Power Anklet': 5 };
export const MEDICINAS = {
  Potion: { ps: 20 }, 'Super Potion': { ps: 60 }, 'Hyper Potion': { ps: 120 }, 'Max Potion': { ps: Infinity },
  'Full Restore': { ps: Infinity, cura: true }, 'Full Heal': { cura: true }, Revive: { revivir: 0.5 }, 'Max Revive': { revivir: 1 },
  'Fresh Water': { ps: 30 }, 'Soda Pop': { ps: 50 }, Lemonade: { ps: 70 }, 'Moomoo Milk': { ps: 100 },
  'Energy Powder': { ps: 60 }, 'Energy Root': { ps: 120 }, 'Heal Powder': { cura: true }, 'Revival Herb': { revivir: 1 },
  Antidote: { cura: ['ven', 'tox'] }, 'Paralyze Heal': { cura: ['par'] }, 'Burn Heal': { cura: ['que'] },
  'Ice Heal': { cura: ['con'] }, Awakening: { cura: ['dor'] },
};
export const ORDEN_MOCHILA = [...Object.keys(BALLS), ...Object.keys(MEDICINAS)];
const INVITADO = ['Poké Ball', 'Great Ball', 'Ultra Ball', 'Master Ball', 'Quick Ball', 'Timer Ball', 'Net Ball', 'Dusk Ball',
  'Potion', 'Super Potion', 'Hyper Potion', 'Max Potion', 'Full Restore', 'Full Heal', 'Revive', 'Max Revive'];
export const esBall = (en) => en in BALLS;

// Qué haría una medicina: { ps, estado } nuevos, o null si no tendría efecto. x: { ps, max, estado }
export function efectoMedicina(med, x) {
  if (!med) return null;
  if (med.revivir) return x.ps > 0 ? null : { ps: Math.max(1, Math.floor(x.max * med.revivir)), estado: null };
  if (x.ps <= 0) return null;
  const cura = x.estado && (med.cura === true || (Array.isArray(med.cura) && med.cura.includes(x.estado)));
  const ps = med.ps ? Math.min(x.max, x.ps + med.ps) : x.ps;
  if (ps === x.ps && !cura) return null;
  return { ps, estado: cura ? null : x.estado };
}

// Lo que hay en la mochila para esta pelea: [{ id, n, en, clase: 'ball' | 'medicina', c? }]
// mochila: Map id -> cantidad (con cuenta) o null (invitado: de todo, sin límite). balls: si se pueden lanzar.
// deJuego: también las de la ZONA SAFARI y el concurso
export function listaMochila(datos, mochila = null, balls = true, deJuego = false) {
  const r = [];
  for (const en of mochila ? ORDEN_MOCHILA : INVITADO) {
    const id = datos.idObj(en);
    if (id <= 0 || (!balls && en in BALLS) || (!deJuego && DE_JUEGO.includes(en))) continue;
    const c = mochila ? mochila.get(id) ?? 0 : null;
    if (c === 0) continue;
    r.push({ id, n: datos.nombreObj(id) || en, en, clase: en in BALLS ? 'ball' : 'medicina', ...(c ? { c } : {}) });
  }
  return r;
}

const ESTADO_X = { dor: 2.5, con: 2.5, par: 1.5, que: 1.5, ven: 1.5, tox: 1.5 };

// Multiplicador de la ball (Master Ball: siempre atrapa)
// b.lugar (Peleas.lugarDe): { agua, pesca, oscuro, atrapados: Set de especies }
export function multiplicador(b, en, objetivo) {
  const lugar = b.lugar ?? {}, mio = b.lados.find((l) => !l.salvaje), yo = mio?.equipo[mio.activo], e = b.datos.especie(objetivo.especie);
  const regla = BALLS[en];
  if (typeof regla === 'number') return regla;
  if (regla === 'veloz') return b.turno <= 1 ? 5 : 1;
  if (regla === 'turno') return Math.min(4, 1 + (b.turno * 1229) / 4096);
  if (regla === 'malla') return b.tiposDe(objetivo).some((t) => t === 6 || t === 11) ? 3.5 : 1; // Bicho o Agua
  if (regla === 'ocaso') return lugar.oscuro ? 3 : 1;
  if (regla === 'nido') return Math.max(1, (41 - objetivo.nivel) / 10);
  if (regla === 'buceo') return lugar.agua ? 3.5 : 1;
  if (regla === 'cebo') return lugar.pesca ? 4 : 1;
  if (regla === 'acopio') return lugar.atrapados?.has(objetivo.original) ? 3.5 : 1;
  if (regla === 'nivel') { const v = (yo?.nivel ?? 1) / objetivo.nivel; return v >= 4 ? 8 : v >= 2 ? 4 : v > 1 ? 2 : 1; }
  if (regla === 'luna') return (e?.ev ?? []).some((v) => v[0] === 7 && v[1] === b.datos.idObj('Moon Stone')) ? 4 : 1;
  if (regla === 'amor') { const [a, o] = [yo, objetivo].map((p) => p && generoDe(b.datos.especie(p.original), p)); return yo && a && o && a !== o && b.datos.especie(yo.original).num === e?.num ? 8 : 1; }
  if (regla === 'rapida') return e?.b[5] >= 100 ? 4 : 1;
  if (regla === 'sueno') return objetivo.estado === 'dor' ? 4 : 1;
  if (regla === 'ente') return ULTRAENTES.has(e?.num) ? 5 : 0.1;
  return 1;
}

// Tirada de captura (generación 5 en adelante): devuelve { sacudidas: 0-3, ok }
export function tiradaCaptura(b, en, objetivo) {
  if (BALLS[en] === 'master') return { sacudidas: 3, ok: true };
  const e = b.datos.especie(objetivo.especie);
  const M = objetivo.stats.ps, H = Math.max(1, objetivo.ps);
  const kg = (e?.p ?? 0) / 10, pesa = en !== 'Heavy Ball' ? 0 : kg >= 300 ? 30 : kg >= 200 ? 20 : kg >= 100 ? 0 : -20;
  const tasa = Math.max(1, (Number.isInteger(e?.c) ? e.c : 45) + pesa);
  const a = Math.floor((((3 * M - 2 * H) * tasa * multiplicador(b, en, objetivo)) / (3 * M)) * (ESTADO_X[objetivo.estado] ?? 1));
  if (a >= 255) return { sacudidas: 3, ok: true };
  const umbral = Math.floor(65536 / (255 / Math.max(1, a)) ** 0.1875);
  let n = 0;
  while (n < 4 && b.azar.entero(65536) < umbral) n++;
  return { sacudidas: Math.min(3, n), ok: n === 4 };
}

// Revisa que se pueda usar (null si sí, o el motivo)
export function validarObjeto(b, li, a) {
  const rival = b.lados[1 - li], lado = b.lados[li];
  if (!rival.salvaje && !rival.entrenador) return 'Contra otro jugador no se usa la mochila.';
  if (!Number.isInteger(a.obj)) return 'Objeto inválido.';
  const en = b.datos.enObj(a.obj);
  if (!(lado.mochila ? ORDEN_MOCHILA : INVITADO).includes(en)) return 'Ese objeto no se puede usar aquí.';
  if (lado.mochila && !(lado.mochila.get(a.obj) > 0)) return 'No te queda.';
  if (DE_JUEGO.includes(en) && !lado.deJuego) return 'Esa BALL solo se usa en la ZONA SAFARI o en el concurso.';
  if (en in BALLS) {
    if (!rival.salvaje) return '¡No se puede atrapar el Pokémon de otro entrenador!';
    if (rival.jefe) return '¡No es momento de atraparlo!';
    if (lado.equipo.length >= 6 && !lado.caja) return 'Tu equipo está lleno: no cabe otro Pokémon. Deja un hueco en el editor (E).';
    return null;
  }
  const med = MEDICINAS[en], x = lado.equipo[a.i];
  if (!Number.isInteger(a.i) || !x) return 'Elige a quién se lo das.';
  if (med.revivir && x.ps > 0) return 'Ese Pokémon no está debilitado.';
  if (!med.revivir && x.ps <= 0) return 'Está debilitado: necesita un Revivir.';
  return efectoMedicina(med, { ps: x.ps, max: x.stats.ps, estado: x.estado }) ? null : 'No tendría ningún efecto.';
}

// Se gasta uno de la mochila (con cuenta)
function gastar(lado, id) {
  if (!lado.mochila) return;
  const n = (lado.mochila.get(id) ?? 0) - 1;
  if (n > 0) lado.mochila.set(id, n); else lado.mochila.delete(id);
  lado.gasto = true;
}

// Usa el objeto (ya validado). Puede terminar la pelea si atrapa.
export function usarObjeto(b, li, a) {
  const lado = b.lados[li], en = b.datos.enObj(a.obj), nombre = b.datos.nombreObj(a.obj) || en;
  gastar(lado, a.obj);
  if (en in BALLS) {
    const objetivo = b.activo(1 - li);
    b.t(`¡${lado.nombre} lanzó una ${nombre}!`);
    const { sacudidas, ok } = tiradaCaptura(b, en, objetivo);
    b.ev.push({ e: 'ball', l: li, obj: a.obj, n: sacudidas, ok });
    if (ok) {
      const n = b.datos.nombreEspecie(objetivo.original);
      b.t(`¡Ya está! ¡${n} atrapado!`);
      lado.capturado = setDe(b, objetivo, { capturado: true });
      if (en === 'Heal Ball') for (const k of ['ps', 'estado', 'pp']) delete lado.capturado[k];
      b.terminar(li, 'captura');
    } else {
      b.t(['¡Oh, no! ¡El Pokémon se ha escapado!', '¡Vaya! ¡Parecía que lo habías atrapado!', '¡Arg! ¡Casi lo consigues!', '¡Rayos! ¡Te faltó muy poco!'][sacudidas]);
    }
    return;
  }
  const med = MEDICINAS[en], x = lado.equipo[a.i];
  const n = b.llama(x);
  b.t(`¡${lado.nombre} usó ${nombre}!`);
  const r = efectoMedicina(med, { ps: x.ps, max: x.stats.ps, estado: x.estado }) ?? { ps: x.ps, estado: x.estado };
  const antes = x.ps, tenia = x.estado;
  x.ps = r.ps;
  if (tenia && !r.estado) { x.estado = null; x.sueno = 0; x.toxico = 0; }
  if (med.revivir) b.t(`¡${n} se recuperó!`);
  else {
    if (x.ps > antes) b.t(`¡${n} recuperó ${x.ps - antes} PS!`);
    if (tenia && !x.estado) b.t(`¡${n} ya no sufre problemas de estado!`);
  }
  if (med.cura === true && x.v?.confuso) x.v.confuso = 0;
  if (a.i === lado.activo || lado.puestos?.includes(a.i)) {
    b.evPs(x);
    b.ev.push({ e: 'est', ...b.posicion(x), est: x.estado });
  }
}

// Un Pokémon de la pelea como set de equipo (lo que se guarda): la especie de antes de megaevolucionar o
// cambiar de forma, los movimientos que traía más los que aprendió, el objeto que llevaba al empezar.
export function setDe(b, p, { capturado = false } = {}) {
  const e = b.datos.especie(p.original);
  const especie = p.original; // (si quiere evolucionar, se pregunta después de la pelea: servidor/evoluciones.mjs)
  const set = {
    especie, nivel: p.nivel, movimientos: [...p.movsBase, ...p.aprendidos].slice(0, 4), habilidad: p.slotHabilidad,
    objeto: capturado ? 0 : p.objetoOriginal, tera: p.teraTipo, naturaleza: p.naturaleza, ivs: [...p.ivs],
    evs: capturado ? [0, 0, 0, 0, 0, 0] : [...p.evs], exp: capturado ? expParaNivel(curvaDe(e), p.nivel) : p.exp,
  };
  for (const m of p.movs) {
    if (m.pp < m.max && set.movimientos.includes(m.id)) (set.pp ??= {})[m.id] = m.pp;
  }
  if (p.shiny) set.shiny = true;
  if (p.mote) set.mote = p.mote;
  if (p.eo) set.eo = p.eo;
  if (p.genero) set.genero = p.genero;
  if (p.cc) set.cc = p.cc;
  if (p.ci) set.ci = p.ci;
  // lo que le queda de PS (en proporción: si subió de nivel, sus PS máximos cambian) y su estado
  const max = calcularStats(b.datos.especie(especie).b, set.nivel, set.ivs, set.evs, set.naturaleza).ps;
  const frac = p.stats.ps > 0 ? Math.max(0, p.ps) / p.stats.ps : 1;
  if (frac < 1) set.ps = p.ps > 0 ? Math.max(1, Math.min(max - 1, Math.round(frac * max))) : 0;
  if (p.estado && p.ps > 0) set.estado = p.estado;
  return set;
}

// Al vencer a un salvaje: experiencia (la mitad a los que no pelearon), EVs, niveles, movimientos y evolución
// rival: el que cayó (por defecto el activo del otro lado); entrenador: vale 1.5 veces más
// Los que pelearon van primero, cada uno con su mensaje; los demás, juntos en uno solo (y otro si alguno subió de nivel),
// para no tener que pasar un texto por POKéMON
export function repartirExp(b, li, caido = null, entrenador = false) {
  if (b.sinExp) return; // (en el FRENTE BATALLA se pelea con copias)
  const lado = b.lados[li], rival = caido || b.activo(1 - li) || b.lados[1 - li].equipo[0];
  const er = b.datos.especie(rival.original);
  if (!er) return;
  const crecen = lado.equipo.map((p, k) => k).filter((k) => lado.equipo[k].ps > 0 && lado.equipo[k].nivel < NIVEL_MAX);
  const resto = crecen.filter((k) => !lado.participantes.has(k)), juntos = resto.length > 1;
  const suma = { ganadas: [], subieron: [], textos: [] }; // lo de los que van juntos
  const crece = (k) => {
    const p = lado.equipo[k], participo = lado.participantes.has(k), junto = juntos && !participo, desde = p.nivel;
    const di = (t) => { if (junto) suma.textos.push(t); else b.t(t); };
    const e = b.datos.especie(p.original), curva = curvaDe(e);
    const n = () => b.llama(p);
    const lleva = b.datos.enObj(p.objetoOriginal), huevo = lleva === 'Lucky Egg' ? 1.5 : 1;
    const ganada = Math.floor(huevo * expGanada({ base: er.x, nivelRival: rival.nivel, nivel: p.nivel, participo, entrenador, ajeno: Boolean(p.eo) }));
    p.exp = Math.min(expParaNivel(curva, NIVEL_MAX), p.exp + ganada);
    // La reserva comparte experiencia. Los EV y sus bonificaciones requieren haber participado.
    if (participo) {
      const multiplicador = lleva === 'Macho Brace' ? 2 : 1;
      p.evs = sumarEvs(p.evs, [0, 1, 2, 3, 4, 5].map(i =>
        (er.y?.[i] ?? 0) * multiplicador + (RECIOS[lleva] === i ? 8 : 0)));
    }
    if (junto) suma.ganadas.push(ganada); else b.t(`¡${n()} ganó ${ganada} puntos de experiencia!`);
    const nuevo = nivelPorExp(curva, p.exp);
    // Una barra por nivel para que la vista pueda llenarla antes de anunciar la subida.
    const barra = () => {
      if (k !== lado.activo && !lado.puestos?.includes(k)) return;
      const siguienteXp = p.nivel < NIVEL_MAX ? expParaNivel(curva, p.nivel + 1) : null;
      b.ev.push({ e: 'xp', ...b.posicion(p), nv: p.nivel, inicioXp: expParaNivel(curva, p.nivel),
        siguienteXp, xp: Math.min(p.exp, siguienteXp ?? p.exp),
        ...(p.nivel < nuevo && p.nivel + 1 < NIVEL_MAX ? { proximo: expParaNivel(curva, p.nivel + 2) } : {}) });
    };
    if (nuevo <= p.nivel) return barra();
    while (p.nivel < nuevo) {
      barra();
      p.nivel++;
      if (!junto) b.t(`¡${n()} subió al nivel ${p.nivel}!`);
      for (const [m, nv] of e.nv || []) {
        if (nv !== p.nivel || !(m > 0) || p.movs.some((x) => x.id === m) || !b.datos.mov(m)) continue;
        const nombre = b.datos.nombreMov(m);
        if (p.movsBase.length + p.aprendidos.length < 4) {
          const max = ppMaximos(b.datos.mov(m));
          p.movs.push({ id: m, pp: max, max });
          p.aprendidos.push(m);
          di(`¡${n()} aprendió ${nombre}!`);
        } else di(`${n()} quiere aprender ${nombre}, pero ya conoce cuatro movimientos. Puedes cambiarlos en el editor (E).`);
      }
    }
    barra();
    if (junto && p.nivel > desde) suma.subieron.push(p);
    const ps = p.ps, max = p.stats.ps;
    aplicarEspecie(b.datos, p, p.especie, false);
    if (p.dmax) p.stats = { ...p.stats, ps: p.stats.ps * 2 }; // sigue dinamaximizado
    p.ps = Math.max(1, Math.min(p.stats.ps, ps + (p.stats.ps - max)));
    if (k === lado.activo || lado.puestos?.includes(k)) b.evPs(p);
    p.subio = true; // al terminar la pelea se mira si ya puede evolucionar (Evoluciones.ofrecer)
  };
  for (const k of crecen) if (!resto.includes(k)) crece(k);
  for (const k of resto) crece(k);
  if (!juntos) return;
  const menos = Math.min(...suma.ganadas), mas = Math.max(...suma.ganadas); // (no todos ganan lo mismo: depende de su nivel)
  b.t(`¡El resto del equipo ganó ${menos === mas ? mas : `de ${menos} a ${mas}`} puntos de experiencia!`);
  const s = suma.subieron, conNivel = s.map((p) => `${b.llama(p)} (${p.nivel})`);
  if (s.length === 1) b.t(`¡${b.llama(s[0])} subió al nivel ${s[0].nivel}!`);
  else if (s.length) b.t(`¡Subieron de nivel ${conNivel.slice(0, -1).join(', ')} y ${conNivel.at(-1)}!`);
  for (const t of suma.textos) b.t(t);
}
