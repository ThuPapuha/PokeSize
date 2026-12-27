// Los juegos con sus reglas aparte, leídos de la ROM (que solo se lee): la PARTIDA SAFARI de la RUTA 121 y el CONCURSO DE
// CAPTURA DE BICHOS del PARQUE NACIONAL. Lo usa hallazgos.mjs: quien te apunta es un regalo más con `partida`, y lo demás va
// en datos/hallazgos.json -> partidas. Lo atiende servidor/partidas.mjs.
import { trazar, conNombres } from './cinematicas.mjs';
import { leerMensaje } from './guiones.mjs';

const GBA = 0x8000000;
// La ZONA SAFARI de QUETZAL es una zona más (se entra gratis y con tus BALLS), pero los textos de la partida de siempre siguen ahí
const SAFARI = {
  hola: 0x39A684, no: 0x39A6F1, pobre: 0x39A716, cobra: 0x39A73C, toma: 0x39A751, recibe: 0x39A76F, empieza: 0x39A78B, lleno: 0x39A7F1,
  dentro: 0x39A8F7, sigue: 0x39A93E, adios: 0x39A961, pasos: 0x39A304, balls: 0x39A346,
};
const PARQUE = '34.121', PUERTA = '34.52';
const GUION = { apunta: 0x3DAA7E, encargado: 0x3EA55B, evalua: 0x3CBF2B };
const SP = { NUZLOCKE: 779, SUELTAS: 687, EMPIEZA: 680, DEVUELVE: 681, CAPTURAS: 682, PUESTO: 684, TUYO: 685, GUARDA: 688, SITIO: 789 };
const BIEN = new Set([SP.DEVUELVE, SP.GUARDA, SP.SITIO]); // siempre hay sitio: aquí las BALLS del concurso no pasan por la MOCHILA
const TABLA = 0x19ADA58, ESPECIES = 41, PREMIOS = [0x19ADC84, 0x19ADC8C, 0x19ADC94, 0x19ADC9C];

export function leerPartidas(rom, nombre) {
  const textos = (guion, responde, contesta) => trazar(rom, guion + GBA, {
    respuestas: responde, special: (id, vars, huecos) => (id === SP.NUZLOCKE || id === SP.SUELTAS ? 0 : BIEN.has(id) ? 1 : contesta?.(id, vars, huecos)),
  }).ops.filter((o) => o[0] === 't').map((o) => conNombres(o[1], nombre));
  const s = Object.fromEntries(Object.entries(SAFARI).map(([k, o]) => [k, [leerMensaje(rom, o + GBA)]]));

  // Apuntarse: con cada respuesta, lo que falta de decir
  const apunta = (r) => textos(GUION.apunta, [1, 1], (id) => (id === SP.EMPIEZA ? r : undefined));
  const si = apunta(0), hola = si.slice(0, 1), primero = si.slice(1, 2), fin = textos(GUION.encargado, [1], (id) => (id === SP.CAPTURAS ? 0 : undefined));
  const puestos = textos(GUION.evalua, [], (id, vars, huecos) => {
    if (id === SP.PUESTO) Object.assign(huecos, { 2: '{QUIEN}', 3: '{CUAL}', 4: '{PUNTOS}' });
    return id === SP.TUYO ? 1 : undefined;
  });
  const cuarto = textos(GUION.evalua, [], (id, vars, huecos) => {
    if (id === SP.PUESTO) Object.assign(huecos, { 2: '{QUIEN}', 3: '{CUAL}', 4: '{PUNTOS}' });
    return id === SP.TUYO ? 4 : undefined;
  });
  const bichos = {
    primero, reglas: si.slice(2), debil: apunta(1).slice(2), sinSitio: apunta(2).slice(2), retirado: fin.slice(1, 2), nada: fin.slice(2),
    evalua: puestos.slice(0, 1), puestos: [puestos[3], puestos[2], puestos[1]], tuya: puestos.slice(4, 5), cuarta: cuarto.slice(4, 5), guardadas: puestos.slice(5, 6),
    gracias: puestos.filter((t) => /participar/.test(t)).slice(-1),
    // [especie, nivel mínimo, nivel máximo, peso, puntos de más]
    tabla: Array.from({ length: ESPECIES }, (_, k) => { const o = TABLA + 8 * k; return [rom.u16(o), rom.u8(o + 2), rom.u8(o + 3), rom.u8(o + 4), rom.u16(o + 6)]; }),
    premios: PREMIOS.map((o) => [0, 1, 2, 3].map((k) => rom.u16(o + 2 * k))),
  };
  const deApuntar = (lado) => ({ antes: hola, pregunta: true, no: textos(GUION.apunta, [0]).slice(1), da: [], luego: [], ya: hola, siempre: true, partida: 'bichos', lado });
  const encargado = { antes: fin.slice(0, 1), pregunta: true, no: textos(GUION.encargado, [0]).slice(1), da: [], luego: [], ya: fin.slice(0, 1), siempre: true, partida: 'bichos', fin: true };
  return {
    npcs: {
      '23.0': { 2: { antes: s.hola, pregunta: true, no: s.no, da: [], luego: [], ya: s.sigue, siempre: true, partida: 'safari' } },
      [PUERTA]: { 3: deApuntar(1), 4: deApuntar(0) }, [PARQUE]: { 3: encargado, 6: encargado },
    },
    partidas: { safari: s, bichos },
  };
}
