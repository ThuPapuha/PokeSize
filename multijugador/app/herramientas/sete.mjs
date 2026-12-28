// Los acertijos de las ISLAS SETE en la ROM: qué hay en cada mapa y qué casillas cambian. La lógica es de servidor/sete.mjs
// (y la del hielo, las placas y las puertas de la historia, de servidor/acertijos.mjs).
//   37.109  { tipo: 'clave', mira, hecho, segunda (el paso en que te enteras de la otra contraseña), textos, cerrada }
//   37.32   { tipo: 'llave', hecho, botones: [[x, y]...], quedan: [[npc, x, y]...] (cada roca en su botón, ya resuelto), texto }
//   37.24 a 37.30  { tipo: 'dormidas', hecho }  sin salvajes hasta que se abren
//   37.53   { tipo: 'triangulo', hablan: [1], npcs, hecho, sitios: [[x, y]...], pasos: [cuántos se pueden dar antes de cada toque] }
import { leerMensaje } from './guiones.mjs';
import { MB_HIELO_FINO, braille, original, seguir, textosDe } from './acertijos.mjs';
import { comportamiento } from './mapas.mjs';

const BANDERA = 0x29, MUEVE = 0x63, TEXTO = 0x0F, TEXTO2 = 0x67, SIETE = 7;
const RUINAS = 0x2216; // las CÁMARAS TANOBY, abiertas
const TRIANGULO = 0x124A450, TOPES = 0x124A47C; // sDeoxysObjectCoords (once lugares) y sStepCaps (diez)
const xy = (k) => k.split(',').map(Number);

const abreHistoria = (hasta, casillas) => ({ rom, grupos, id, p }) => ({ tipo: 'historia', partes: [{ hasta, parches: p.como(original(rom, grupos, id), casillas) }] });

export function sete() {
  return {
    // CUEVA GLACIADA: el hielo fino se agrieta, y a la segunda caes al piso de abajo
    '36.111': ({ rom, m, p }) => ({
      tipo: 'hielo', cae: '36.112', grieta: p.pieza(0x35A), roto: p.pieza(0x35B),
      partes: [{ hielo: [...m.bloques.keys()].filter((i) => comportamiento(rom, m, i % m.ancho, Math.floor(i / m.ancho)) === MB_HIELO_FINO), escalera: [] }],
    }),

    // Las placas: el abecedario de la CUEVA ASCUAS, la SALA RUBÍ y la CUEVA PUNTEADA (por dónde bajar lo dice cada una)
    ...Object.fromEntries(['36.96', '36.102', '36.116', '36.117', '36.118', '36.119', '36.120'].map((id) => [id, braille(null)])),
    // VALLE RUINAS: la puerta punteada de la CUEVA PUNTEADA, con CORTE
    '37.114': (q) => {
      const r = braille({ hecho: 0x222F, mov: 'Cut', en: [[24, 25]] })(q);
      r.puerta.cerrada = q.p.como(original(q.rom, q.grupos, q.id), [[24, 24]]);
      return r;
    },

    // MONTE ASCUAS: el camino a la SALA RUBÍ, cuando los ROCKET la abren. ALMACÉN: las flechas del fondo miran al revés hasta
    // ganarle al primer ADMINISTRADOR
    '36.97': abreHistoria('e:k-celio-gema', [[42, 39]]),
    '36.114': abreHistoria('t:rom-36-114-3', [[26, 20], [27, 20]]),

    // PRADO: la puerta del ALMACÉN pide dos contraseñas
    '37.109': ({ rom, grupos, id, p, g }) => {
      const textos = seguir(rom, g.carteles.get('12,21')).filter(([op]) => op === TEXTO || op === TEXTO2).map(([op, , , , l32]) => leerMensaje(rom, l32(op === TEXTO ? 1 : 0)));
      if (textos.length !== 3) throw new Error('la puerta del ALMACÉN no es como se esperaba');
      const [abierta, dos, una] = textos;
      return { tipo: 'clave', mira: [[12, 21]], hecho: 0x222E, segunda: 'e:k-zafiro', textos: { abierta, dos, una }, cerrada: p.como(original(rom, grupos, id), [[12, 21]]) };
    },

    // LLAVE TANOBY: siete rocas en siete botones
    '37.32': ({ rom, g }) => {
      const quedan = [], [, ptr] = [...g.casillas][0];
      let hecho = 0;
      for (const [op, , , l16] of seguir(rom, g.mapa.get(3))) if (op === MUEVE) quedan.push([l16(0), l16(2), l16(4)]);
      for (const [op, , , l16] of seguir(rom, ptr)) if (op === BANDERA) hecho = l16(0);
      const [texto] = textosDe(rom, ptr);
      if (quedan.length !== SIETE || g.casillas.size !== SIETE || hecho !== RUINAS) throw new Error('la LLAVE TANOBY no es como se esperaba');
      return { tipo: 'llave', hecho, botones: [...g.casillas.keys()].map(xy), quedan, texto };
    },
    ...Object.fromEntries([24, 25, 26, 27, 28, 29, 30].map((n) => [`37.${n}`, () => ({ tipo: 'dormidas', hecho: RUINAS })])),

    // ISLA ORIGEN: el triángulo se mueve cada vez que lo tocas; hay que llegar a cada lugar en los pasos justos
    '37.53': ({ rom, g }) => {
      const n = g.npcs.get(1), sitios = Array.from({ length: 11 }, (_, i) => [rom.u8(TRIANGULO + 2 * i), rom.u8(TRIANGULO + 2 * i + 1)]);
      return { tipo: 'triangulo', hablan: [1], npcs: [{ i: 1, x: sitios[0][0], y: sitios[0][1], e: n.e, g: n.g }], hecho: 0x220B, sitios, pasos: Array.from({ length: 10 }, (_, i) => rom.u8(TOPES + i)) };
    },
  };
}
