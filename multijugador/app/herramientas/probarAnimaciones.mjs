// Corre en Node las animaciones de los movimientos con el código traducido del juego y la ROM de Quetzal
// (leída en su lugar, sin copiarla). Sirve para encontrar fallos y para ver cuadros sueltos.
//
//   node herramientas/probarAnimaciones.mjs                 todas: informe de errores y duración
//   node herramientas/probarAnimaciones.mjs 57 7 <carpeta>  hoja de cuadros PNG de Surf y Puño Fuego
//     --rival   ataca el rival      --dobles   combate doble (el primero de cada lado contra el segundo rival)
//     --general / --estado / --especial   los números son de esa tabla (B_ANIM_*), no movimientos; --arg=N
//   node herramientas/probarAnimaciones.mjs --general        todas las de una tabla: informe de errores
//
// La ROM se toma de QUETZAL_ROM o de la ruta de siempre.
import fs from 'node:fs';
import path from 'node:path';
import { Imagen } from './rom.mjs';
import * as modulo from '../datos/anim/motor.js';
import { EscenaGba } from '../publico/gba/escena.js';
import { QUETZAL } from '../publico/gba/pegamento.js';
import { expandirRom } from '../publico/gba/romDispersa.js';

const RUTA_ROM = process.env.QUETZAL_ROM || 'PokemonQuetzalSpanishAlpha9v1.gba';
const MAX_CUADROS = 900;

// QUETZAL_ROM_DISPERSA=1 usa datos/anim/rom.bin (lo que ve el navegador) en vez de la ROM completa
export function crearEscena(ganchos = {}, opciones = {}) {
  const rom = process.env.QUETZAL_ROM_DISPERSA
    ? expandirRom(new Uint8Array(fs.readFileSync(new URL('../datos/anim/rom.bin', import.meta.url))))
    : new Uint8Array(fs.readFileSync(RUTA_ROM));
  return new EscenaGba(modulo, rom, ganchos, { semilla: 0, ...opciones }); // azar fijo: cada corrida se repite igual
}

export const COMBATE = {
  jugador: [{ especie: 6, personalidad: 0x12345678, ps: 100, psMax: 100, nivel: 50 }], // Charizard
  rival: [{ especie: 9, personalidad: 0x9ABCDEF0, ps: 100, psMax: 100, nivel: 50 }], // Blastoise
  terreno: 9,
};

export const COMBATE_DOBLE = {
  jugador: [COMBATE.jugador[0], { especie: 3, personalidad: 0x2468ACE0, ps: 100, psMax: 100, nivel: 50 }], // Venusaur
  rival: [COMBATE.rival[0], { especie: 25, personalidad: 0x13579BDF, ps: 100, psMax: 100, nivel: 50 }], // Pikachu
  terreno: 9, dobles: true,
};

// Corre un movimiento hasta que termina; devuelve { cuadros, error, se }
// dibujarCada: cada cuántos cuadros se dibuja la pantalla cuando hay alCuadro (1 = todos)
// tabla: null (movimiento) o 'general' | 'estado' | 'especial' (mov es entonces el número B_ANIM_*; arg, su argumento)
// semilla: la del azar del juego para esta corrida (si no, la de la escena)
// bola: { objeto, caso } para B_ANIM_BALL_THROW (ver EscenaGba.lanzarAnimacion); con esc.ganchos.idBall
export function correr(esc, mov, { alCuadro, dibujarCada = 1, atacante = 0, objetivo = 1, turno = 0, tipo = null, combate = COMBATE, tabla = null, arg = 0, semilla = null, bola = null } = {}) {
  const sonidos = [];
  esc.ganchos.se = (id) => sonidos.push(id);
  const antes = esc.semilla;
  if (semilla != null) esc.semilla = semilla;
  esc.preparar(combate);
  esc.semilla = antes;
  esc.consultoTipo = false;
  const r = { mov, cuadros: 0, error: null, se: sonidos };
  try {
    const ok = tabla ? esc.lanzarAnimacion(tabla, mov, atacante, objetivo, { arg, bola }) : esc.lanzarMovimiento(mov, atacante, objetivo, { turno, tipo });
    if (!ok) { r.error = 'sin guion'; return r; }
    while (esc.animando && r.cuadros < MAX_CUADROS) {
      esc.paso({ dibujar: Boolean(alCuadro) && (r.cuadros + 1) % dibujarCada === 0 });
      r.cuadros++;
      alCuadro?.(r.cuadros);
    }
    if (esc.animando) r.error = `no termina en ${MAX_CUADROS} cuadros`;
    r.dependeDelTipo = esc.consultoTipo;
    r.usaAzar = esc.usoAzar;
  } catch (e) {
    r.error = `${e.message} (cuadro ${r.cuadros})`;
    r.pila = e.stack?.split('\n').slice(1, 6).map((l) => l.trim()).join(' | ');
  }
  return r;
}

// Hoja de cuadros: uno de cada `cada`, en filas de 6
function hoja(esc, mov, carpeta, { cada = 4, sufijo = '', ...op } = {}) {
  const cuadros = [];
  const r = correr(esc, mov, {
    ...op,
    alCuadro: (k) => { if (k % cada === 1) cuadros.push(Uint32Array.from(esc.pantalla)); },
  });
  const cols = 6, filas = Math.max(1, Math.ceil(cuadros.length / cols));
  const img = new Imagen(cols * 240, filas * 160);
  cuadros.forEach((c, i) => {
    const x0 = (i % cols) * 240, y0 = Math.floor(i / cols) * 160;
    for (let y = 0; y < 160; y++) for (let x = 0; x < 240; x++) {
      const v = c[y * 240 + x];
      img.pon(x0 + x, y0 + y, [v & 255, (v >>> 8) & 255, (v >>> 16) & 255]);
    }
  });
  fs.mkdirSync(carpeta, { recursive: true });
  const archivo = path.join(carpeta, `mov-${mov}${sufijo}.png`);
  fs.writeFileSync(archivo, img.png());
  return { ...r, archivo };
}

if (process.argv[1]?.endsWith('probarAnimaciones.mjs')) {
  const args = process.argv.slice(2);
  const esc = crearEscena();
  const rival = args.includes('--rival'), dobles = args.includes('--dobles');
  const tabla = ['general', 'estado', 'especial'].find((t) => args.includes(`--${t}`)) ?? null;
  const arg = Number(args.find((a) => a.startsWith('--arg='))?.slice(6) ?? 0);
  // --ball=N --caso=C: B_ANIM_BALL_THROW (--especial 3) con esa Poké Ball (enum PokeBall) y ballThrowCaseId
  const ball = args.find((a) => a.startsWith('--ball='));
  if (ball) esc.ganchos.idBall = (x) => x;
  const op = {
    tabla, arg,
    ...(ball ? { bola: { objeto: Number(ball.slice(7)), caso: Number(args.find((a) => a.startsWith('--caso='))?.slice(7) ?? 4) } } : {}),
    ...(rival ? { atacante: 1, objetivo: 0 } : {}),
    ...(dobles ? { combate: COMBATE_DOBLE, objetivo: rival ? 2 : 3 } : {}),
  };
  const numeros = args.filter((x) => /^\d+$/.test(x)).map(Number);
  if (numeros.length) {
    const carpeta = args.find((a) => !/^\d+$/.test(a) && !a.startsWith('--')) || 'salida-anim';
    const sufijo = `${tabla ? `-${tabla}` : ''}${arg ? `-${arg}` : ''}${op.bola ? `-ball${op.bola.objeto}-caso${op.bola.caso}` : ''}${rival ? '-rival' : ''}${dobles ? '-dobles' : ''}`;
    for (const a of numeros) {
      const r = hoja(esc, a, carpeta, { ...op, sufijo });
      console.log(`${tabla ?? 'mov'} ${a}: ${r.cuadros} cuadros${r.error ? `, ERROR ${r.error}
  ${r.pila ?? ''}` : ''} -> ${r.archivo} (se: ${r.se.join(',')})`);
    }
  } else {
    const errores = {};
    let bien = 0;
    const t0 = Date.now();
    const desde = tabla ? 0 : 1;
    const hasta = tabla ? QUETZAL[{ general: 'nAnimGenerales', estado: 'nAnimEstados', especial: 'nAnimEspeciales' }[tabla]] : QUETZAL.nAnimMovimientos;
    for (let mov = desde; mov < hasta; mov++) {
      const r = correr(esc, mov, op);
      if (r.error) (errores[r.error.replace(/ \(cuadro \d+\)/, '')] ??= []).push(mov);
      else bien++;
      if (r.error && Object.values(errores).flat().length <= 5) console.log(mov, r.error, r.pila ?? '');
    }
    console.log(`${bien} bien de ${hasta - desde} en ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    for (const [e, movs] of Object.entries(errores).sort((a, b) => b[1].length - a[1].length)) console.log(`${movs.length} x ${e}: ${movs.slice(0, 20).join(' ')}`);
  }
}
