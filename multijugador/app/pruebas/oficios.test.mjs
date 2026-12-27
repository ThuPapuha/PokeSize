// Quien te cambia un POKéMON, quien revive los fósiles, la LOTERÍA, los MOTES y el entrenador original
import test from 'node:test';
import assert from 'node:assert/strict';
import { regionViva, datos, leerJson, especie } from './regionViva.mjs';
import { limpiarMote } from '../publico/reglas.js';
import { expGanada } from '../publico/crecimiento.js';
import { validarEquipo } from '../servidor/combate/pokemon.mjs';
import { Batalla } from '../servidor/combate/motor.mjs';
import { numeroId, aciertos, alIrse, alVolver } from '../servidor/oficios.mjs';

const v = regionViva('hoenn');
test.after(() => v.s?.cerrar?.());
const mapas = v.sin ? {} : leerJson('datos', 'hallazgos.json').mapas;
const oficios = (k) => Object.entries(mapas).flatMap(([m, s]) => Object.entries(s.regalos ?? {}).filter(([, r]) => r[k]).map(([i, r]) => [`${m}#${i}`, r]));

// j le habla a la persona i de ese mapa y va contestando; devuelve lo que se dijo en cada cuadro
async function hablar(c, mapa, i, ...opciones) {
  const { s } = v, { j } = c, m = s.juego.mapas.get(mapa), k = s.juego.npcs.de(m).findIndex((o) => o?.n && (o.n.regalo ?? o.n.i) === i && (!o.n.actor || o.n.regalo !== undefined));
  assert.ok(k >= 0, `${mapa}#${i} no está`);
  j.cine = null; j.escena = null; j.mapa = mapa;
  v.h.visible = () => true;
  assert.equal(s.juego.hallazgos.hablar(j, k), true);
  const dichos = [await c.hasta('dialogo')];
  for (const o of opciones) {
    const n = dichos.at(-1).opciones, opcion = typeof o === 'number' ? o : n.findIndex((t) => t.startsWith(o));
    assert.ok(opcion >= 0, `${o} no está en ${n}`);
    s.juego.hallazgos.seguir(j, { opcion }, j.historiaEspera);
    dichos.push(await c.hasta('dialogo'));
  }
  return dichos.map((d) => d.textos.join(' '));
}

test('de la ROM: 16 intercambios, tres que reviven fósiles, dos loterías y el INSPECTOR', { skip: v.sin }, () => {
  const cambios = oficios('cambio');
  assert.equal(cambios.length, 16);
  for (const [k, { cambio: c, antes, luego, otro, ya, no }] of cambios) {
    for (const sp of [c.pide, c.da]) assert.ok(datos.especie(sp)?.sel, `${k}: ${sp}`);
    assert.ok(antes.join(' ').includes(datos.nombreEspecie(c.pide)), `${k} no dice qué quiere`);
    for (const l of [luego, otro, ya, no]) assert.ok(l.length && !/\{|\?\?\?/.test(l.join(' ')), `${k}: ${l}`);
  }
  assert.deepEqual(oficios('fosiles').map(([k]) => k).sort(), ['11.1#5', '35.60#3', '38.69#2']);
  for (const [, { fosiles: f }] of oficios('fosiles')) for (const sp of [...f.sueltos.map((x) => x[1]), ...f.pares.map((x) => x[2])]) assert.ok(datos.especie(sp)?.sel, String(sp));
  assert.deepEqual(oficios('loteria').map(([k]) => k).sort(), ['13.16#2', '34.79#4']);
  assert.deepEqual(oficios('motes').map(([k]) => k), ['9.5#1']);
  assert.doesNotMatch(JSON.stringify(oficios('loteria')), /Master Ball/i);
});

test('el del GASTLY: solo quiere un RALTS, y el que da trae sus IV y su dueño', { skip: v.sin }, async () => {
  await v.abrir();
  const { h, s } = v, c = await v.conectar('Trueque'), { j } = c, baya = datos.idObj('Oran Berry');
  h.eventos.rescate = () => false; h.puedeEntrar = () => true;
  j.equipo = []; h.darPokemon(j, 'Pikachu', 20); h.darPokemon(j, 'Ralts', 17, { objeto: baya });
  const tenia = j.mochila.get(baya) ?? 0;
  assert.match((await hablar(c, '11.10', 1, 'NO')).at(-1), /peor para ti/);
  assert.match((await hablar(c, '11.10', 1, 'SÍ', 'NO')).at(-1), /peor para ti/);
  assert.match((await hablar(c, '11.10', 1, 'SÍ', 'Pikachu')).at(-1), /no me lo parece/);
  assert.match((await hablar(c, '11.10', 1, 'SÍ', 'Ralts')).at(-1), /Pórtate bien/);
  const g = j.equipo[1];
  assert.deepEqual([g.especie, g.nivel, g.eo, g.mote, g.ivs], [especie('Gastly'), 17, 'Quetzal', undefined, [15, 15, 15, 15, 15, 15]]);
  assert.equal(j.mochila.get(baya), tenia + 1);
  assert.ok(j.cuenta.hallazgos.includes('r:11.10#1') && j.cuenta.equipo[1].eo === 'Quetzal');
  assert.match((await hablar(c, '11.10', 1)).at(-1), /cariño y esmero/);
  // y su mote no se cambia
  s.juego.oficios.mensaje(j, { t: 'mote', i: 1, mote: 'Sombra' });
  assert.match((await c.hasta('equipo_error')).texto, /solo su primer dueño/);
  assert.equal(j.equipo[1].mote, undefined);
});

test('los fósiles: uno solo, o dos mitades de GALAR, y se gastan', { skip: v.sin }, async () => {
  const { h, s } = v, c = await v.conectar('Fosil'), { j } = c, m = s.juego.mochila, [raiz, ave, plesio] = [168, 176, 179];
  j.equipo = []; h.darPokemon(j, 'Pikachu', 20);
  assert.doesNotMatch((await hablar(c, '11.1', 5)).at(-1), /Querrías reanimarlo/);
  m.sumar(j, raiz, 1);
  assert.match((await hablar(c, '11.1', 5, 'SÍ', m.nombre(raiz))).at(-1), /vivito y coleando[^]*recibió Lileep/);
  assert.deepEqual([j.equipo[1].especie, j.equipo[1].nivel, j.mochila.get(raiz) ?? 0], [especie('Lileep'), 20, 0]);
  m.sumar(j, ave, 1);
  assert.match((await hablar(c, '11.1', 5, 'SÍ', m.nombre(ave))).at(-1), /un fósil más/);
  assert.equal(j.mochila.get(ave), 1);
  m.sumar(j, plesio, 1);
  await hablar(c, '11.1', 5, 'SÍ', m.nombre(ave), m.nombre(plesio));
  assert.deepEqual([datos.nombreEspecie(j.equipo[2].especie), j.mochila.get(ave) ?? 0, j.mochila.get(plesio) ?? 0], ['Arctozolt', 0, 0]);
  // debajo de una piedra puede haber uno
  s.juego.hallazgos.probFosil = 1;
  assert.match(s.juego.hallazgos.bajoRoca(j)[0], /encontró/);
  s.juego.hallazgos.probFosil = 0;
  assert.deepEqual(s.juego.hallazgos.bajoRoca(j), []);
});

test('la LOTERÍA: una vez al día, y cuentan el Nº ID de cada POKéMON', { skip: v.sin }, async () => {
  const { h, s } = v, c = await v.conectar('Suerte'), { j } = c, mio = numeroId('Suerte'), otro = (d) => String((Number(d) + 1) % 10);
  j.equipo = []; h.darPokemon(j, 'Pikachu', 20);
  s.juego.oficios.numero = `${[...mio.slice(0, 3)].map(otro).join('')}${mio.slice(3)}`;
  assert.match((await hablar(c, '13.16', 2, 'SÍ')).at(-1), new RegExp(`${s.juego.oficios.numero}[^]*dos dígitos`));
  assert.equal(j.mochila.get(71), 1);
  assert.match((await hablar(c, '13.16', 2)).at(-1), /mañana/);
  j.regalosHoy = {};
  j.equipo[0].eo = 'Dontae';
  s.juego.oficios.numero = numeroId('DONTAE'); // el gordo, con uno intercambiado: no es una MASTER BALL
  assert.match((await hablar(c, '13.16', 2, 'SÍ')).at(-1), /cinco dígitos/);
  assert.equal(j.mochila.get(datos.idObj('Shiny Charm')), 1);
  assert.equal(j.mochila.get(datos.idObj('Master Ball')) ?? 0, 0);
  assert.deepEqual([aciertos('12345', '92345'), aciertos('12345', '12346'), aciertos('00000', '00000')], [4, 0, 5]);
  assert.match(numeroId('Ñandú'), /^\d{5}$/);
  assert.equal(numeroId('Ñandú'), numeroId('ñandu'));
});

test('los motes: se cambian cuando quieras, los guarda el servidor y salen en la pelea', { skip: v.sin }, async () => {
  const { h, s } = v, c = await v.conectar('Bautista'), { j } = c;
  j.equipo = []; h.darPokemon(j, 'Pikachu', 20);
  const poner = (mote) => s.juego.oficios.mensaje(j, { t: 'mote', i: 0, mote });
  poner('  Rayito ');
  assert.equal(j.equipo[0].mote, 'Rayito');
  assert.equal(j.cuenta.equipo[0].mote, 'Rayito');
  // el navegador no se lo inventa (ni de quién era): solo con su mensaje
  const vuelve = h.conSalud(j, validarEquipo(datos, [{ ...j.equipo[0], mote: 'Otro', eo: 'Nadie' }]).equipo);
  assert.deepEqual([vuelve[0].mote, vuelve[0].eo], ['Rayito', undefined]);
  // ni uno que no se puede usar
  poner('<b>');
  assert.match((await c.hasta('equipo_error')).texto, /no se puede usar/);
  // en la pelea se le llama así, y al acabar lo sigue teniendo
  const { mote: _, ...salvaje } = j.equipo[0];
  const b = new Batalla({ datos, lados: [{ nombre: 'Bautista', equipo: j.equipo }, { salvaje: true, ia: true, nombre: '', equipo: [salvaje] }] });
  assert.equal(b.nombre(b.activo(0)), 'Rayito');
  assert.equal(b.publico(b.activo(0)).n, 'Rayito');
  assert.equal(b.equipoFinal(0)[0].mote, 'Rayito');
  poner('');
  assert.equal('mote' in j.equipo[0], false);
  poner('pikachu'); // como su especie: es no tener
  assert.equal('mote' in j.equipo[0], false);
  // el INSPECTOR te abre la ventana en el que elijas
  const { j: k } = c;
  await hablar(c, '9.5', 1, 'SÍ');
  s.juego.hallazgos.seguir(k, { opcion: 0 }, k.historiaEspera);
  assert.equal((await c.hasta('mote_pide')).i, 0);
  assert.deepEqual(['Ñu 2', '¡Ay!', 'demasiadolargo', '-x', '\u200b', 3].map(limpiarMote), ['Ñu 2', '¡Ay!', 'demasiadolar', '', '', '']);
});

test('de mano en mano: se acuerda de su primer dueño y con otro gana 1,5 veces la experiencia', () => {
  const ana = { nombre: 'Ana' }, luis = { nombre: 'Luis', cuenta: { nombre: 'Luis', origen: 'Lucho' } }, s = { especie: 1 };
  const conLuis = alVolver(alIrse(s, ana), luis), conOtro = alVolver(alIrse(conLuis, luis), { nombre: 'Eva' });
  assert.deepEqual([conLuis.eo, conOtro.eo, s.eo], ['Ana', 'Ana', undefined]);
  assert.equal('eo' in alVolver(alIrse(conOtro, { nombre: 'Eva' }), ana), false);
  assert.equal('eo' in alVolver({ ...s, eo: 'lucho' }, luis), false); // cambió de nombre
  const base = { base: 100, nivelRival: 20, nivel: 20 };
  assert.equal(expGanada({ ...base, ajeno: true }), Math.floor((expGanada(base) * 3) / 2));
});
