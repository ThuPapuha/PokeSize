// La historia de Hoenn con las cinemáticas de la ROM, por el protocolo del navegador: qué escena sale, cuándo, qué
// deja y con qué sigue. El navegador de aquí no las dibuja: en cuanto llegan contesta que terminaron.
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cargarDatos } from '../servidor/combate/datos.mjs';
import { validarEquipo, curvaDe } from '../servidor/combate/pokemon.mjs';
import { Cuentas } from '../servidor/cuentas.mjs';
import { crearServidor, PROTOCOLO } from '../servidor/servidor.mjs';
import { cargarHistoriaRegion, ponerActores } from '../servidor/historias.mjs';
import { cargarProyecto } from '../servidor/proyectos.mjs';
import { DIRECCIONES, OPUESTA, puedePisar, casillaDeEnfrente } from '../publico/reglas.js';
import { expParaNivel } from '../publico/crecimiento.js';

const APP = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), DATOS = path.join(APP, 'datos');
const leerJson = (...p) => JSON.parse(fs.readFileSync(path.join(APP, ...p), 'utf8'));
const hay = ['indice.json', 'cinematicas.json', 'combate'].every((f) => fs.existsSync(path.join(DATOS, f)));
const indice = hay ? leerJson('datos', 'indice.json') : null, datos = hay ? cargarDatos(path.join(DATOS, 'combate')) : null;
const sin = hay && indice.regiones?.hoenn && datos ? false : 'faltan datos/ (con las cinemáticas)';
const especie = (n) => datos.especies.findIndex((e) => e?.sel && e.n === n);

let s, puerto, cuentas, hoenn, avisos;
const pases = {}, abiertos = new Set();

before(async () => {
  if (sin) return;
  cuentas = new Cuentas({ scryptOpciones: { N: 1024, r: 8, p: 1 } });
  const limites = cuentas.limites.bind(cuentas);
  cuentas.limites = (ip) => { const l = limites(ip); l.intentos.tomar = () => true; return l; };
  const crudos = Object.entries(indice.mapas).filter(([, m]) => m.region === 'hoenn').map(([id]) => leerJson('datos', 'mapas', `${id}.json`));
  const r = cargarProyecto(leerJson('proyectos', 'hoenn.json'), { mapas: crudos, datos, sprites: indice.npcs ?? [] });
  const h = cargarHistoriaRegion(leerJson('historia', 'hoenn.json'), { proyecto: 'hoenn', dirDatos: DATOS, datos });
  const puestos = ponerActores(crudos, h);
  avisos = puestos.avisos;
  for (const id of puestos.cambiados) r.mapasJson.set(id, JSON.stringify(crudos.find((m) => m.id === id)));
  s = crearServidor({
    puerto: 0, host: '127.0.0.1', mapa: crudos.find((m) => m.id === indice.regiones.hoenn.inicio), mapas: crudos, max: 8,
    personajes: ['chica', 'chico'], cuentas, combate: datos, log: () => {}, opcionesPelea: { encuentro: 0 },
    proyectos: [{ id: 'hoenn', nombre: r.proyecto.nombre, mapasJson: r.mapasJson, resumen: r.proyecto, region: 'hoenn', nombreRegion: 'Hoenn', inicio: indice.regiones.hoenn.inicio, historia: h }],
  });
  puerto = await s.escuchar();
  hoenn = s.juego.historias.get('hoenn');
  for (const m of s.juego.mapas.values()) for (const o of s.juego.npcs.de(m)) if (o) o.pausa = performance.now() + 600000; // nadie se mueve solo
});
after(() => s?.cerrar());
afterEach(async () => { for (const c of [...abiertos]) await cerrar(c); });
async function cerrar(c) { c.ws.close(); await c.cerrado; await new Promise((ok) => setTimeout(ok, 50)); }

async function conectar(nombre, base = 'chica') {
  pases[nombre] ??= (await cuentas.crear(nombre, 'secreto1', { base, colores: {} }, `10.1.${Object.keys(pases).length}.1`)).token;
  const ws = new WebSocket(`ws://127.0.0.1:${puerto}/ws`), cola = [], esperas = [], vistos = [];
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    vistos.push(m.t === 'cinematica' ? `cinematica(${m.id})` : m.t === 'dialogo' ? `dialogo(${m.textos.at(-1).slice(0, 40)})` : m.t);
    if (vistos.length > 14) vistos.shift();
    const w = esperas.shift();
    if (w) w(m); else cola.push(m);
  };
  const cerrado = new Promise((ok) => ws.addEventListener('close', ok));
  await new Promise((ok, mal) => { ws.onopen = ok; ws.onerror = mal; });
  const c = {
    ws, cerrado, cola, vistos, enviar: (m) => ws.send(JSON.stringify(m)),
    recibir: (ms = 3000) => (cola.length ? Promise.resolve(cola.shift()) : new Promise((ok, mal) => {
      const t = setTimeout(() => { esperas.splice(esperas.indexOf(f), 1); mal(new Error('no llegó ningún mensaje')); }, ms);
      const f = (m) => { clearTimeout(t); ok(m); };
      esperas.push(f);
    })),
    async hasta(tipos, ms = 3000, cumple = () => true) {
      const lista = [tipos].flat(), fin = Date.now() + ms;
      for (;;) {
        const m = Date.now() < fin ? await this.recibir(Math.max(1, fin - Date.now())).catch(() => null) : null;
        if (!m) throw new Error(`no llegó ningún "${lista.join('/')}" (llegó: ${vistos.join(', ')})`);
        if (lista.includes(m.t) && cumple(m)) return m;
      }
    },
  };
  abiertos.add(c);
  cerrado.then(() => abiertos.delete(c));
  c.enviar({ t: 'hola', v: PROTOCOLO, modo: 'pase', pase: pases[nombre] });
  let m = await c.hasta(['elige_region', 'bienvenida']);
  if (m.t === 'elige_region') { c.enviar({ t: 'region', region: 'hoenn' }); m = await c.hasta('bienvenida'); }
  c.yo = m;
  c.j = s.juego.jugadores.get(m.id);
  for (const k of ['mensajes', 'acciones', 'viajes', 'pasos', 'charla']) if (c.j[k]) c.j[k].tomar = () => true;
  return c;
}

function fuerte(j) {
  j.equipo = ['Rayquaza', 'Mewtwo', 'Groudon', 'Kyogre', 'Garchomp', 'Miraidon'].map((nombre) => {
    const sp = especie(nombre), movs = ['Dragon Claw', 'Earthquake', 'Psychic', 'Surf', 'Thunderbolt', 'Crunch', 'Ice Beam', 'Flamethrower', 'Aura Sphere'];
    const r = validarEquipo(datos, [{ especie: sp, nivel: 100, exp: expParaNivel(curvaDe(datos.especie(sp)), 100), movimientos: [...datos.aprende[sp]].filter((m) => movs.includes(datos.mov(m)?.en)).slice(0, 4),
      habilidad: 0, objeto: 0, tera: 0, naturaleza: 0, ivs: Array(6).fill(31), evs: Array(6).fill(0) }]);
    return r.equipo[0];
  });
}

async function pelear(c, primero) {
  let pide = primero.pide;
  for (let k = 0; k < 600; k++) {
    if (pide) {
      const si = pide.movs?.map((x, i) => (x.ok ? i : -1)).filter((i) => i >= 0) ?? [];
      c.enviar({ t: 'accion', a: pide.tipo === 'cambio' ? { tipo: 'cambio', i: pide.equipo.findIndex((x) => x.ok) } : { tipo: 'mov', i: si[k % si.length] ?? 0 } });
      pide = null;
    }
    const m = await c.recibir(6000);
    if (m.t === 'combate_pide') pide = m.pide;
    if (m.t === 'combate_fin') return m;
  }
  throw new Error('el combate no terminó');
}

// Contesta todo lo que siga (escenas, textos, peleas) hasta que `listo()`. Devuelve lo que se vio, en orden.
async function seguir(c, listo, visto = []) {
  while (!listo()) {
    const m = await c.hasta(['cinematica', 'dialogo', 'combate', 'viaje', 'cine_cierra', 'equipo_ok', 'historia', 'corrige', 'mochila', 'aviso', 'combate_fin'], 5000);
    if (m.t === 'cinematica') { visto.push(m.id); assert.ok(c.j.cine, 'el servidor la da por empezada'); c.enviar({ t: 'cine_fin' }); }
    if (m.t === 'dialogo') { visto.push('texto'); if (m.seguir) c.enviar({ t: 'historia_seguir', pagina: 0, bola: 1 }); }
    if (m.t === 'viaje') visto.push(`viaje ${m.mapa}`);
    if (m.t === 'cine_cierra') visto.push('cierra');
    if (m.t === 'combate' && m.demo) { visto.push('demo'); await c.hasta('combate_fin'); } else if (m.t === 'combate') {
      visto.push('pelea');
      assert.equal((await pelear(c, m)).ganador, 0, visto.join(' '));
    }
  }
  return visto;
}

async function pararse(c, mapa, x, y, dir) {
  if (!s.juego.teletransportar(c.j, mapa, x, y, dir)) throw new Error(`no se pudo ir a ${mapa} ${x},${y}`);
  await c.hasta('viaje');
}

async function hablarCon(c, quien) {
  const { mapa } = hoenn.sitios.actores[quien] ?? { mapa: [...s.juego.mapas.values()].find((m) => s.juego.npcs.de(m).some((o) => o?.n?.ruta === quien || o?.n?.clave === quien)).id };
  const m = s.juego.mapas.get(mapa), lista = s.juego.npcs.de(m), i = lista.findIndex((o) => [o?.n?.actor, o?.n?.ruta, o?.n?.clave].includes(quien)), o = lista[i];
  const d = [o.dir, 1, 2, 3, 4].find((k) => puedePisar(m, o.x + DIRECCIONES[k][0], o.y + DIRECCIONES[k][1], 0) && !s.juego.npcs.en(m, o.x + DIRECCIONES[k][0], o.y + DIRECCIONES[k][1], c.j));
  let k = 0;
  do { // al entrar puede salir antes una escena suelta
    assert.ok(++k < 9, `con ${quien} no deja de salir ${c.j.cine?.id}`);
    if (c.j.cine) await escenasDespues(c, { id: quien });
    await pararse(c, mapa, o.x + DIRECCIONES[d][0], o.y + DIRECCIONES[d][1], OPUESTA[d]);
  } while (c.j.cine);
  assert.deepEqual(casillaDeEnfrente(m, c.j.x, c.j.y, c.j.dir), [o.x, o.y]);
  c.enviar({ t: 'hablar', i });
}

// Le habla a quien lleva a otro lado y elige a dónde (o que sí)
async function embarcar(c, clave, opcion) {
  await hablarCon(c, clave);
  const d = await c.hasta('dialogo', 3000, (m) => m.opciones?.length);
  assert.ok(d.opciones.includes(opcion), `${clave}: ${d.opciones}`);
  c.enviar({ t: 'historia_seguir', opcion: d.opciones.indexOf(opcion) });
}

// Llega caminando a una de las casillas de la escena (el último paso lo da el navegador)
async function pisar(c, mapa, claves) {
  const m = s.juego.mapas.get(mapa);
  for (const [x, y] of claves) for (const d of [2, 1, 3, 4]) {
    const px = x - DIRECCIONES[d][0], py = y - DIRECCIONES[d][1];
    if (claves.some(([a, b]) => a === px && b === py) || !puedePisar(m, px, py, 0) || !puedePisar(m, x, y, 0) || s.juego.npcs.en(m, px, py, c.j)) continue;
    await pararse(c, mapa, px, py, d);
    c.enviar({ t: 'paso', x, y, dir: d });
    return;
  }
  throw new Error(`no hay por dónde pisar ${mapa} ${claves.join(' ')}`);
}
const casillas = (id) => Object.keys(hoenn.cine.datos[id].claves).filter((k) => !k.includes('|')).map((k) => k.split(',').map(Number));

test('todos los personajes caben en su mapa con las cinemáticas puestas', { skip: sin }, () => {
  assert.deepEqual(avisos, []);
  assert.ok(hoenn.cine.escenas.length >= 30);
  for (const p of hoenn.pasos.values()) if (p.cine) assert.ok(hoenn.cine.dePaso(p), p.id);
});

test('Hoenn con cinemáticas, de la mudanza al Salón de la Fama', { skip: sin, timeout: 120000 }, async () => {
  const c = await conectar('Ana'), visto = {};
  assert.deepEqual(c.yo.escena?.id, 'camioneta');
  for (const paso of [...hoenn.pasos.values()]) {
    assert.equal(hoenn.actuales(c.j)[0]?.id, paso.id);
    const hecho = () => c.j.historia.hechos.has(paso.id), d = hoenn.cine.dePaso(paso);
    if (paso.id !== 'mudanza' && !c.j.historiaEspera && !c.j.cine && !c.j.pelea) c.cola.length = 0;
    if (c.j.cine || c.j.historiaEspera || c.j.pelea) { /* ya empezó solo (sigue del anterior) */ } else if (paso.id === 'mudanza') c.enviar({ t: 'historia_escena' });
    else if (paso.interaccion === 'reloj') { await pararse(c, '1.1', 5, 2, 2); c.enviar({ t: 'historia_reloj' }); } else if (paso.id === 'rescate') { /* sale solo */ }
    else if (paso.campeon) break;
    else {
      if (c.j.equipo.length && paso.id !== 'laboratorio') fuerte(c.j);
      if (paso.guia && paso.id !== 'liga') { const t = s.juego.proyectoDe(c.j).resumen.transportes.find((x) => x.clave === paso.guia); await pararse(c, t.destino.mapa, t.destino.x, t.destino.y, 2); await escenasDespues(c, paso); }
      if (hecho()) { /* al entrar */ } else if (d?.tipo === 'cas') await pisar(c, d.mapa, casillas(paso.cine[0].split('#')[0]));
      else if (d?.tipo === 'mapa') { if (!c.j.cine) await pararse(c, d.mapa, ...casillas(paso.cine[0].split('#')[0])[0], 1); }
      else if (paso.gimnasio) await hablarCon(c, `auto-gim-${paso.gimnasio}`);
      else if (paso.viaje) await embarcar(c, 'auto-viaje-2', 'C. PORTUAL');
      else await hablarCon(c, paso.actor);
    }
    try { visto[paso.id] = await seguir(c, hecho); } catch (e) { e.message = `${paso.id}: ${e.message}`; throw e; }
    if (paso.viaje) { await c.hasta('cinematica'); c.enviar({ t: 'cine_fin' }); assert.equal((await c.hasta('viaje')).mapa, paso.viaje.a); }
    if (paso.gimnasio) assert.equal(s.juego.entrenadores.medallas(c.j).length, paso.gimnasio);
    for (const [k, v] of Object.entries(await escenasDespues(c, paso))) visto[k] = v;
  }
  assert.deepEqual(visto.mudanza.slice(0, 3), ['llegada-villa#0', 'viaje 1.0', 'casa-nueva#0']);
  assert.ok(visto.norman.includes('norman#0'));
  assert.deepEqual(visto.ralts.filter((x) => x !== 'viaje 0.0'), ['ralts#0', 'demo', 'ralts#1', 'viaje 8.1', 'ralts-vuelta#0']);
  assert.deepEqual(visto['recluta-museo'], ['museo#0', 'pelea']);
  assert.ok(visto['recluta-museo-dos'].includes('museo#1') && visto['recluta-museo-dos'].includes('pelea'));
  assert.equal(hoenn.actuales(c.j)[0].id, 'liga');
  assert.ok(c.j.mochila.has(datos.idObj('HM01')));

  // los viajes del SR. ARENQUE y del teleférico: se ven y llegan a donde deben
  for (const [clave, opcion, mapa] of [['auto-viaje-1', 'SÍ', '0.11'], ['auto-viaje-2', 'PETALIA', '0.19'], ['auto-viaje-4', 'SÍ', '0.11'], ['auto-viaje-5', 'SÍ', '19.1'], ['auto-viaje-6', 'SÍ', '19.0']]) {
    await escenasDespues(c, { id: clave });
    c.cola.length = 0;
    await embarcar(c, clave, opcion);
    const t = s.juego.proyectoDe(c.j).resumen.transportes.find((q) => q.clave === clave), v = [];
    for (const refs = hoenn.region.viajesCine[clave]; v.length < refs.length;) { v.push((await c.hasta('cinematica')).id.split('#')[0]); c.enviar({ t: 'cine_fin' }); if (v.length === refs.length) assert.deepEqual(v, refs); }
    await c.hasta(['viaje', 'cine_cierra', 'corrige']);
    await new Promise((ok) => setTimeout(ok, 30));
    assert.deepEqual([c.j.mapa, c.j.x, c.j.y], [mapa, t.destino.x, t.destino.y], clave);
    assert.equal(c.j.cine, null);
  }
  // y al ganarle al campeón: el SALÓN DE LA FAMA y de vuelta al vestíbulo
  const liga = s.juego.proyectoDe(c.j).resumen.entrenadores.filter((e) => e.tipo === 'liga');
  for (const e of liga.filter((x) => !x.campeon)) c.j.proyecto.vencidos.add(e.clave);
  fuerte(c.j);
  await hablarCon(c, liga.find((e) => e.campeon).clave);
  const final = await seguir(c, () => c.j.mapa === '16.10');
  assert.ok(final.indexOf('pelea') >= 0 && final.indexOf('salon-fama#0') > final.indexOf('pelea'), final.join(' '));
  assert.ok(hoenn.pasos.get('liga') && c.j.historia.hechos.has('liga'));
});

// ------------------------------------------------------------ lo que Quetzal añade (con la historia terminada)
async function campeona(nombre) {
  const c = await conectar(nombre), h = c.j.historia;
  await escenasDespues(c, { id: nombre });
  c.j.cine = null; c.j.historiaEspera = null;
  h.cap = hoenn.guion.capitulos.length;
  for (const id of hoenn.pasos.keys()) h.hechos.add(id);
  for (const e of hoenn.cine.escenas) if (!/^(anime|rocket|trampa)-/.test(e.id) && !hoenn.actores[e.actor]?.pide) h.escenas.add(e.id);
  fuerte(c.j);
  hoenn.enviarEstado(c.j);
  return c;
}
const seVe = (c, actor) => hoenn.visible(c.j, actor);

test('el Team Rocket: se le gana en un pueblo, da su PIKACHU y se va de todos', { skip: sin, timeout: 30000 }, async () => {
  const c = await campeona('Rita'), suyos = Object.keys(hoenn.actores).filter((k) => k.startsWith('rocket-'));
  assert.equal(suyos.length, 64);
  assert.ok(suyos.every((k) => seVe(c, k)));
  const antes = c.j.equipo.length + c.j.caja.length;
  await hablarCon(c, 'rocket-0-0-10');
  const v = await seguir(c, () => c.j.historia.escenas.has('team-rocket'));
  assert.deepEqual(v.slice(0, 3), ['rocket-0-0-10#0', 'pelea', 'rocket-0-0-10#1']);
  assert.ok(suyos.every((k) => !seVe(c, k)));
  assert.equal(c.j.equipo.length + c.j.caja.length, antes + 1);
  assert.ok([...c.j.equipo, ...c.j.caja].some((p) => p.especie === especie('Pikachu') && p.nivel === 50));
});

test('un entrenador del anime: pelea una vez, da lo suyo y luego solo habla', { skip: sin, timeout: 30000 }, async () => {
  const c = await campeona('Hugo'), quien = 'anime-0-8-6'; // ALAIN: dos CHARMANDER
  const antes = c.j.equipo.length + c.j.caja.length;
  await hablarCon(c, quien);
  const v = await seguir(c, () => c.j.historia.escenas.has(quien));
  assert.ok(v.includes('pelea'), v.join(' '));
  assert.equal(c.j.equipo.length + c.j.caja.length, antes + 2);
  await escenasDespues(c, { id: quien });
  c.cola.length = 0;
  assert.ok(seVe(c, quien));
  await hablarCon(c, quien);
  assert.ok((await c.hasta(['dialogo', 'cinematica'])).textos.at(-1).includes('Ash'));
});

test('un legendario: sale según el equipo con el que entras, y si huyes hay que volver a entrar', { skip: sin, timeout: 30000 }, async () => {
  const c = await campeona('Iris'), quien = 'legendario-articuno', a = hoenn.actores[quien], m = s.juego.mapas.get(a.mapa), fuera = '0.0';
  const lado = () => { const d = [1, 2, 3, 4].find((k) => puedePisar(m, a.x + DIRECCIONES[k][0], a.y + DIRECCIONES[k][1], 0)); return [a.x + DIRECCIONES[d][0], a.y + DIRECCIONES[d][1], OPUESTA[d]]; };
  const entrar = async () => { await pararse(c, fuera, 15, 17, 1); await pararse(c, a.mapa, ...lado()); };
  await entrar();
  assert.equal(seVe(c, quien), false, 'con otro equipo no está');
  const hielo = ['Lapras', 'Glalie', 'Walrein', 'Regice', 'Jynx'].map((n) => ({ ...structuredClone(c.j.equipo[1]), especie: especie(n) }));
  c.j.equipo = validarEquipo(datos, hielo.map((p) => ({ ...p, exp: expParaNivel(curvaDe(datos.especie(p.especie)), 100), movimientos: [...datos.aprende[p.especie]].slice(0, 4), habilidad: 0, tera: 0 }))).equipo;
  assert.equal(c.j.equipo.length, 5);
  assert.equal(seVe(c, quien), false, 'se mira al entrar');
  await entrar();
  assert.equal(seVe(c, quien), true);
  const hablar = async () => {
    c.cola.length = 0;
    c.enviar({ t: 'hablar', i: s.juego.npcs.de(m).findIndex((o) => o?.n?.actor === quien) });
    assert.equal((await c.hasta('cinematica')).id, 'articuno#0');
    c.enviar({ t: 'cine_fin' });
    return c.hasta('combate');
  };
  await hablar();
  c.enviar({ t: 'accion', a: { tipo: 'huir' } });
  assert.equal((await c.hasta('combate_fin', 6000)).ganador ?? null, null);
  await new Promise((ok) => setTimeout(ok, 40));
  assert.equal(seVe(c, quien), false, 'huiste: ya no está');
  assert.equal(c.j.historia.escenas.has('articuno'), false);
  await entrar();
  assert.equal(seVe(c, quien), true, 'al volver a entrar, sí');
  assert.equal((await pelear(c, await hablar())).ganador, 0);
  await new Promise((ok) => setTimeout(ok, 40));
  await entrar();
  assert.equal(seVe(c, quien), false, 'vencido: ya no vuelve');
});

// Después de un paso con pelea llega la escena de cuando ganas (el paso ya cuenta)
async function escenasDespues(c, paso) {
  const r = {};
  for (let k = 0; k < 6; k++) {
    await new Promise((ok) => setTimeout(ok, 15));
    if (!c.j.cine || hoenn.actuales(c.j)[0]?.id === c.j.cine.paso) return r;
    r[`${paso.id}+${k}`] = [`${c.j.cine.id}#${c.j.cine.n}`];
    c.enviar({ t: 'cine_fin' });
  }
  return r;
}
