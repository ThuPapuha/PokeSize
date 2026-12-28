// La gente que hace algo más que hablar o regalar, leída de la ROM (que solo se lee): lo que dice en cada momento y sus tablas.
//   cambio    te cambia un POKéMON tuyo por el suyo (sIngameTrades: cuál pide, cuál da, sus IV, su habilidad, su naturaleza y su EO)
//   fosiles   le devuelve la vida a un fósil (los de GALAR, de dos en dos)
//   loteria   compara el número del día con el Nº ID de tus POKéMON
//   motes     el INSPECTOR de los MOTES
// Los guiones llaman a rutinas del juego (`special`): aquí se sabe quién es quién por cuál llama, y se contesta por ellas.
// Lo usan hallazgos.mjs y gente.mjs (es un regalo más: { antes, pregunta, no, da: [], luego, ya, ...lo suyo }) y lo atiende
// servidor/oficios.mjs.
import { trazar, conNombres } from './cinematicas.mjs';
import { leerTexto } from './rom.mjs';

const VAR_A = 0x8004, VAR_B = 0x8005, VAR_C = 0x8006, VAR_OBJ = 0x800E, VAR_ESPECIE = 0x800A;
const SP = { ELEGIR: 172, CAMBIO: 265, CUAL: 268, HAY_FOSIL: 561, ELIGE_FOSIL: 562, ES_FOSIL: 563, ES_MITAD: 564, ENCAJAN: 565, REVIVE: 567, NUMERO: 270, DICE_NUMERO: 349, COMPARA: 271, MOTE: 339, CON_MOTE: 348 };
const CAMBIOS = 0x5E7C94, CAMBIO = 60; // sIngameTrades, y lo que ocupa cada uno
const FOSILES = 0x12C002E, PRIMER_FOSIL = 165, ULTIMO_FOSIL = 179, AVES = [176, 177], PLESIO = [178, 179]; // una mitad y la otra
export const NIVEL_FOSIL = 20;
const PREMIOS = 0x1284B18, MASTER_BALL = 4;

const hueco = (n) => `{E:${n}}`;

// special(id, vars, huecos) contesta por la rutina
function decir(rom, guion, nombre, estado, { responde = [], mas = [], special = () => undefined }) {
  const { ops } = trazar(rom, guion, { vars: new Map(estado.vars), banderas: new Set([...(estado.banderas ?? []), ...mas]), respuestas: responde, special });
  const textos = (l) => l.filter((o) => o[0] === 't').map((o) => conNombres(o[1], nombre)).filter((t) => t.trim());
  const r = ops.findIndex((o) => o[0] === 'r');
  return { ops, antes: textos(r < 0 ? ops : ops.slice(0, r)), sigue: r < 0 ? [] : textos(ops.slice(r)), pone: ops.filter((o) => o[0] === 'ban' && o[2] === 1).map((o) => o[1]) };
}

export function leerCambio(rom, k) {
  const o = CAMBIOS + CAMBIO * k, personalidad = rom.u32(o + 36);
  return {
    pide: rom.u16(o + 56), da: rom.u16(o + 14), mote: leerTexto(rom, o, 13), eo: leerTexto(rom, o + 43, 8), ivs: Array.from({ length: 6 }, (_, i) => rom.u8(o + 16 + i)),
    habilidad: rom.u8(o + 22), naturaleza: personalidad % 25, objeto: rom.u16(o + 40),
  };
}

function cambio(rom, guion, nombre, estado) {
  let c = null;
  const con = (bien) => (id, vars, huecos) => {
    if (id === SP.CAMBIO) {
      c = leerCambio(rom, vars.get(VAR_A));
      huecos[2] = hueco(c.pide);
      huecos[3] = hueco(c.da);
      return c.pide;
    }
    if (id === SP.ELEGIR) vars.set(VAR_A, 0);
    return id === SP.CUAL ? (bien ? c.pide : 0xFFFF) : undefined;
  };
  const si = decir(rom, guion, nombre, estado, { responde: [1], special: con(true) }), otro = decir(rom, guion, nombre, estado, { responde: [1], special: con(false) });
  const no = decir(rom, guion, nombre, estado, { responde: [0], special: con(true) }), ya = decir(rom, guion, nombre, estado, { mas: si.pone, special: con(true) });
  // (el nombre con que lo llama es el que ya trae puesto: «¡Cuida de GASTLY!»)
  return { antes: si.antes, pregunta: true, no: no.sigue, da: [], luego: si.sigue, otro: otro.sigue, ya: ya.antes, cambio: c };
}

function fosiles(rom, guion, nombre, estado) {
  const sueltos = [], pares = [];
  for (let k = PRIMER_FOSIL; k <= ULTIMO_FOSIL; k++) if (k < AVES[0]) sueltos.push([k, rom.u16(FOSILES + 4 * k)]);
  for (const a of AVES) for (const [i, b] of PLESIO.entries()) pares.push([a, b, rom.u16(FOSILES + 4 * a + 2 * i)]);
  const con = ({ hay = 1, mitad = 0, encajan = 1 }) => {
    let vez = 0;
    return (id, vars) => {
      if (id === SP.HAY_FOSIL) return hay;
      if (id === SP.ELIGE_FOSIL) { vars.set(VAR_OBJ, vez++ && mitad ? PLESIO[0] : mitad ? AVES[0] : PRIMER_FOSIL); return undefined; }
      if (id === SP.ES_MITAD) return mitad;
      if (id === SP.ENCAJAN) return vez > 2 ? 1 : encajan;
      if (id === SP.REVIVE) { vars.set(VAR_ESPECIE, sueltos[0][1]); return 0; }
      return id === SP.ES_FOSIL ? 1 : undefined;
    };
  };
  const nada = decir(rom, guion, nombre, estado, { special: con({ hay: 0 }) }), uno = decir(rom, guion, nombre, estado, { responde: [1], special: con({}) });
  const dos = decir(rom, guion, nombre, estado, { responde: [1], special: con({ mitad: 1 }) }), no = decir(rom, guion, nombre, estado, { responde: [0], special: con({}) });
  const [obj, pk] = [nombre('O', PRIMER_FOSIL), nombre('E', sueltos[0][1])], suelto = (l) => l.map((t) => t.replaceAll(obj, '{OBJETO}').replaceAll(pk, '{POKEMON}'));
  return { antes: nada.antes, oferta: uno.antes.slice(nada.antes.length), no: no.sigue, da: [], luego: suelto(uno.sigue), otro: dos.sigue.slice(0, 1), ya: nada.antes, siempre: true, fosiles: { sueltos, pares, nivel: NIVEL_FOSIL } };
}

function loteria(rom, guion, nombre, estado) {
  const con = (aciertos) => (id, vars, huecos) => {
    if (id === SP.DICE_NUMERO) huecos[2] = '{NUMERO}';
    if (id === SP.COMPARA) { vars.set(VAR_A, aciertos); vars.set(VAR_B, aciertos ? rom.u16(PREMIOS + 2 * (aciertos - 1)) : 0); vars.set(VAR_C, 0); }
    return undefined;
  };
  const [nada, ...ganan] = [0, 1, 2, 3, 4].map((n) => decir(rom, guion, nombre, estado, { responde: [1], special: con(n) }));
  const no = decir(rom, guion, nombre, estado, { responde: [0], special: con(0) }), ya = decir(rom, guion, nombre, estado, { mas: nada.pone, special: con(0) });
  const juntos = nada.sigue.findIndex((t) => t.includes('{NUMERO}')) + 1; // hasta ahí es igual para todos
  // La MASTER BALL solo la da la historia: el premio gordo es un AMULETO IRIS
  const premios = ganan.map((g, k) => { const obj = rom.u16(PREMIOS + 2 * k), textos = g.sigue.slice(juntos, juntos + 2); return obj === MASTER_BALL ? { gordo: true, textos: textos.map((t) => t.replace(nombre('O', obj), '{PREMIO}')) } : { obj, textos }; });
  return { antes: nada.antes, pregunta: true, no: no.sigue, da: [], luego: nada.sigue.slice(0, juntos), ya: ya.antes, diario: true, loteria: { premios, nada: nada.sigue.slice(juntos), adios: nada.sigue.slice(-1) } };
}

function motes(rom, guion, nombre, estado) {
  const si = decir(rom, guion, nombre, estado, { responde: [1] }), no = decir(rom, guion, nombre, estado, { responde: [0] });
  return { antes: si.antes, pregunta: true, no: no.sigue, da: [], luego: si.sigue.slice(0, 1), ya: no.sigue, siempre: true, motes: true };
}

// El oficio de quien habla con ese guion, o null si no tiene
export function leerOficio(rom, guion, nombre, estado = {}) {
  const usa = new Set();
  trazar(rom, guion, {
    vars: new Map(estado.vars), banderas: new Set(estado.banderas), respuestas: [1],
    special: (id, vars) => { usa.add(id); if (id === SP.ELEGIR) vars.set(VAR_A, 0); return id === SP.CAMBIO ? 1 : undefined; },
  });
  if (usa.has(SP.CAMBIO)) return cambio(rom, guion, nombre, estado);
  if (usa.has(SP.HAY_FOSIL)) return fosiles(rom, guion, nombre, estado);
  if (usa.has(SP.NUMERO) && usa.has(SP.DICE_NUMERO)) return loteria(rom, guion, nombre, estado);
  return usa.has(SP.MOTE) && usa.has(SP.CON_MOTE) ? motes(rom, guion, nombre, estado) : null;
}
