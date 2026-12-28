// Las peleas que salen de una cinemática, con el juego del navegador de verdad (y una pantalla de mentiras): la escena se
// queda quieta detrás y la ventana de la pelea se tiene que ver, ganes o pierdas, y al final vuelves a poder caminar.
// (Se llegó a esconder con las demás ventanas: el servidor esperaba tu movimiento y en la pantalla no había nada.)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { validarEquipo, curvaDe } from '../servidor/combate/pokemon.mjs';
import { DIRECCIONES, puedePisar, esAgua } from '../publico/reglas.js';
import { expParaNivel } from '../publico/crecimiento.js';
import { APP, sin, s, historia as hoenn, prender, apagar, entrar, disparar, tecla, dormir } from './navegadorFalso.mjs';

// las clases de la pantalla que esconden las ventanas, según la hoja de estilos
const css = fs.readFileSync(path.join(APP, 'publico', 'estilo.css'), 'utf8');
const esconden = [...css.matchAll(/#pantalla\.([\w-]+)\s+\[data-ventana\][^{}]*\{[^{}]*(?:visibility:\s*hidden|display:\s*none)/g)].map((m) => m[1]);
const $ = (id) => document.getElementById(id), abierta = () => !$('combate').hidden, tapada = () => esconden.some((c) => $('pantalla').classList.contains(c));

let n;
before(async () => {
  if (sin) return;
  await prender('hoenn', { activarGrupo: 'team-rocket' }); // probar también la escena temporalmente pausada
  n = await entrar();
  await n.jugar(n.libre, 'terminar la mudanza', 6000);
});
after(apagar);

function equipo(nombre, nivel, movs) {
  const { datos } = hoenn, especie = datos.especies.findIndex((e) => e?.sel && e.n === nombre);
  const r = validarEquipo(datos, [{ especie, nivel, exp: expParaNivel(curvaDe(datos.especie(especie)), nivel), movimientos: movs.map((m) => datos.idMov(m)), habilidad: 0, objeto: 0,
    tera: 0, naturaleza: 0, ivs: Array(6).fill(31), evs: Array(6).fill(0) }]);
  assert.equal(r.equipo?.length, 1, `${nombre}: ${r.error}`);
  n.j.equipo = r.equipo;
}
// siempre usa el primero: uno al que ningún tipo es inmune
const fuerte = () => equipo('Rayquaza', 100, ['Flamethrower', 'Earthquake', 'Dragon Claw', 'Crunch']);
// solo contra los seis del TEAM ROCKET, RAYQUAZA pierde una de cada cuatro (el veneno de ARBOK); MEWTWO, ninguna de 600
const contraRocket = () => equipo('Mewtwo', 100, ['Psychic', 'Flamethrower', 'Ice Beam', 'Thunderbolt']);

// Te para donde empieza la escena, con todo lo de antes de ese paso hecho (sin paso: la historia terminada)
async function pararse(id, paso = null) {
  const { j, jugar, libre } = n, h = j.historia, pasos = [...hoenn.pasos.values()], k = paso ? pasos.findIndex((p) => p.id === paso) : pasos.length;
  h.hechos = new Set(pasos.slice(0, k).map((p) => p.id));
  h.cap = pasos[k]?.cap ?? hoenn.ultimo;
  hoenn.enviarEstado(j);
  const d = hoenn.cine.datos[id], [x, y, dir] = d.guiones[0][0].inicio;
  j.cineViaje = true; // que al llegar no salga otra
  assert.ok(s.juego.teletransportar(j, d.mapa, x, y, dir), id);
  await jugar(() => libre() && n.estado.mundo.mapa.id === d.mapa, `llegar a ${d.mapa}`, 1500);
  j.cineViaje = false;
}

// Deja pasar el juego hasta que quedes libre, peleando lo que salga. Devuelve cuántas peleas se vieron.
async function pelear(que) {
  const { estado, cuadros, jugar, libre } = n;
  let peleas = 0, antes = false, escena = 0;
  const mirar = () => {
    const ya = abierta();
    if (ya && !antes) peleas++;
    if (ya && antes) { // ya pasó al menos un cuadro con ella abierta
      assert.equal(tapada(), false, `${que}: la pelea está abierta pero no se ve`);
      tecla('KeyZ');
    } else if (!ya && !antes && estado.cine && !estado.cine.fija) {
      escena++;
      assert.equal(tapada(), true, `${que}: con la escena andando no debe haber ventanas encima`);
    }
    antes = ya;
    return libre() && !abierta();
  };
  do { // libre de verdad: sin nada en camino desde el servidor (aquí el reloj del juego corre mucho más que el suyo)
    await jugar(mirar, que, 9000);
    await dormir(25);
    cuadros(1);
  } while (!libre() || abierta() || n.j.cine || n.j.pelea);
  assert.ok(escena > 0, `${que}: se vio la escena`);
  assert.equal(tapada(), false, `${que}: al terminar vuelven las ventanas`);
  assert.deepEqual(n.errores, []);
  return peleas;
}

async function camina(que) {
  const { j, jugar } = n, m = s.juego.mapaDe(j), { x, y } = j;
  const d = [1, 2, 3, 4].find((k) => {
    const a = x + DIRECCIONES[k][0], b = y + DIRECCIONES[k][1];
    return puedePisar(m, a, b, 0) && !esAgua(m, a, b) && !s.juego.npcs.en(m, a, b, j) && !hoenn.cine.en(j, a, b);
  });
  const code = [null, 'ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'][d];
  assert.ok(code, `${que}: hay a dónde caminar`);
  disparar('window', 'keydown', { code, key: code });
  try { await jugar(() => j.x !== x || j.y !== y, `${que}: caminar`, 600); } finally { disparar('window', 'keyup', { code, key: code }); }
}

test('la hoja de estilos esconde las ventanas mientras hay una escena o un texto', { skip: sin }, () => {
  assert.ok(esconden.includes('en-dialogo'), esconden.join(' '));
});

test('la pelea del recluta del BOSQUE PETALIA se ve: si pierdes vas al CENTRO POKéMON', { skip: sin, timeout: 60000 }, async () => {
  const { j } = n;
  await pararse('bosque-petalia', 'recluta-bosque');
  equipo('Magikarp', 5, ['Splash']);
  hoenn.empezarPaso(j, hoenn.pasos.get('recluta-bosque'));
  assert.equal(await pelear('perder con el recluta'), 1);
  assert.equal(j.historia.hechos.has('recluta-bosque'), false);
  assert.notEqual(j.mapa, '24.11');
  await camina('después de perder');
});

test('y si ganas sigue la escena y se cumple el paso', { skip: sin, timeout: 60000 }, async () => {
  const { j } = n;
  await pararse('bosque-petalia', 'recluta-bosque');
  fuerte();
  hoenn.empezarPaso(j, hoenn.pasos.get('recluta-bosque'));
  assert.equal(await pelear('ganarle al recluta'), 1);
  assert.ok(j.historia.hechos.has('recluta-bosque'));
  await camina('después de ganar');
});

test('la demostración de BLASCO con su RALTS se ve', { skip: sin, timeout: 60000 }, async () => {
  const { j } = n;
  await pararse('ralts', 'ralts');
  hoenn.empezarPaso(j, hoenn.pasos.get('ralts'));
  assert.equal(await pelear('BLASCO y RALTS'), 1);
  assert.ok(j.historia.hechos.has('ralts'));
});

// una de cada clase: entrenador de la ROM en medio de la escena, POKéMON fijo, y las que mandan una pelea tras otra
for (const [id, clase, lleva = fuerte] of [['rocket-0-0-10', 'el Team Rocket', contraRocket], ['kecleon-0-34-35', 'un KECLEON invisible'], ['celebi', 'un legendario'], ['estratos', 'varias seguidas']]) {
  test(`${clase}: la pelea de en medio de la escena se ve`, { skip: sin, timeout: 60000 }, async () => {
    const { j } = n, escena = hoenn.cine.porId.get(id);
    await pararse(escena.cine[0].split('#')[0]);
    lleva();
    assert.ok(hoenn.cine.empezarEscena(j, escena), id);
    assert.ok(await pelear(id) >= (id === 'estratos' ? 2 : 1), `${id}: hubo pelea`);
    assert.ok(j.historia.escenas.has(id) || j.historia.escenas.has(escena.grupo), `${id}: queda vista`);
  });
}

// En el CASINO manda el servidor: con el MONEDERO se abre su ventana, sin que salga también lo que decía la ROM
test('casino: A en el mostrador, en una tragaperras y en la ruleta pide lo suyo y no abre un texto', { skip: sin }, async () => {
  const { j, jugar, libre, estado } = n, { juego } = s, mandados = [], enviar = juego.enviar;
  j.historia.hechos = new Set(hoenn.pasos.keys());
  j.mochila.set(juego.casino.monedero, 1);
  juego.enviar = function (a, m) { if (m.t === 'casino' || m.t === 'dialogo') mandados.push(m.abrir ?? m.t); return enviar.call(this, a, m); };
  try {
    for (const [x, y, dir, abre] of [[11, 4, 2, 'fichas'], [14, 4, 2, 'premios'], [9, 6, 3, 'tragaperras'], [14, 9, 2, 'ruleta']]) {
      j.cineViaje = true;
      assert.ok(juego.teletransportar(j, '10.3', x, y, dir));
      await jugar(() => libre() && estado.mundo.mapa.id === '10.3' && estado.yo.x === x && estado.yo.y === y, `llegar a ${abre}`, 1500);
      mandados.length = 0;
      tecla('KeyZ');
      assert.equal(estado.dialogo ?? null, null, `${abre}: sale además un texto`);
      await jugar(() => mandados.length, abre, 300);
      assert.deepEqual(mandados, [abre]);
      tecla('Escape');
    }
  } finally { juego.enviar = enviar; j.cineViaje = false; }
});
