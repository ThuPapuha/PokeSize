// Una región viva para las pruebas: el servidor con su proyecto, su historia y las cinemáticas de la ROM, y un navegador que
// juega por el protocolo. No dibuja nada: en cuanto llega una escena contesta que terminó.
// Lo usan cinematicasServidor.test.mjs (Hoenn), kanto.test.mjs y johto.test.mjs.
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

export const APP = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), DATOS = path.join(APP, 'datos');
export const leerJson = (...p) => JSON.parse(fs.readFileSync(path.join(APP, ...p), 'utf8'));
const hay = ['indice.json', 'cinematicas.json', 'combate'].every((f) => fs.existsSync(path.join(DATOS, f)));
export const indice = hay ? leerJson('datos', 'indice.json') : null, datos = hay ? cargarDatos(path.join(DATOS, 'combate')) : null;
export const especie = (n) => datos.especies.findIndex((e) => e?.sel && e.n === n);
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));

// Seis de nivel 100 que le ganan a cualquiera
export function fuerte(j) {
  j.equipo = ['Rayquaza', 'Mewtwo', 'Groudon', 'Kyogre', 'Garchomp', 'Miraidon'].map((nombre) => {
    const sp = especie(nombre), movs = ['Dragon Claw', 'Earthquake', 'Psychic', 'Surf', 'Thunderbolt', 'Crunch', 'Ice Beam', 'Flamethrower', 'Aura Sphere'];
    const r = validarEquipo(datos, [{ especie: sp, nivel: 100, exp: expParaNivel(curvaDe(datos.especie(sp)), 100), movimientos: [...datos.aprende[sp]].filter((m) => movs.includes(datos.mov(m)?.en)).slice(0, 4),
      habilidad: 0, objeto: 0, tera: 0, naturaleza: 0, ivs: Array(6).fill(31), evs: Array(6).fill(0) }]);
    return r.equipo[0];
  });
}

export async function pelear(c, primero) {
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

export function regionViva(region) {
  const sin = hay && indice.regiones?.[region] && datos ? false : `faltan datos/ (con ${region} y las cinemáticas)`;
  const pases = {}, abiertos = new Set(), v = { region, sin, avisos: [] };
  let s, h, puerto, cuentas;

  async function abrir() {
    if (sin) return v;
    cuentas = new Cuentas({ scryptOpciones: { N: 1024, r: 8, p: 1 } });
    const limites = cuentas.limites.bind(cuentas);
    cuentas.limites = (ip) => { const l = limites(ip); l.intentos.tomar = () => true; return l; };
    const crudos = Object.entries(indice.mapas).filter(([, m]) => m.region === region).map(([id]) => leerJson('datos', 'mapas', `${id}.json`));
    const r = cargarProyecto(leerJson('proyectos', `${region}.json`), { mapas: crudos, datos, sprites: indice.npcs ?? [] });
    const hr = cargarHistoriaRegion(leerJson('historia', `${region}.json`), { proyecto: region, dirDatos: DATOS, datos });
    const puestos = ponerActores(crudos, hr);
    for (const id of puestos.cambiados) r.mapasJson.set(id, JSON.stringify(crudos.find((m) => m.id === id)));
    const hallazgos = fs.existsSync(path.join(DATOS, 'hallazgos.json')) ? leerJson('datos', 'hallazgos.json') : undefined;
    s = crearServidor({
      puerto: 0, host: '127.0.0.1', mapa: crudos.find((m) => m.id === indice.regiones[region].inicio), mapas: crudos, max: 8,
      personajes: ['chica', 'chico'], cuentas, combate: datos, log: () => {}, opcionesPelea: { encuentro: 0 }, ...(hallazgos ? { hallazgos } : {}),
      proyectos: [{ id: region, nombre: r.proyecto.nombre, mapasJson: r.mapasJson, resumen: r.proyecto, region, nombreRegion: region, inicio: indice.regiones[region].inicio, historia: hr }],
    });
    puerto = await s.escuchar();
    h = s.juego.historias.get(region);
    for (const m of s.juego.mapas.values()) for (const o of s.juego.npcs.de(m)) if (o) o.pausa = performance.now() + 600000; // nadie se mueve solo
    return Object.assign(v, { s, h, cuentas, puerto, pases, avisos: puestos.avisos, crudos });
  }
  const cerrarTodos = async () => { for (const c of [...abiertos]) await cerrar(c); };
  async function cerrar(c) { c.ws.close(); await c.cerrado; await espera(50); }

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
    if (m.t === 'elige_region') { c.enviar({ t: 'region', region }); m = await c.hasta('bienvenida'); }
    c.yo = m;
    c.j = s.juego.jugadores.get(m.id);
    for (const k of ['mensajes', 'acciones', 'viajes', 'pasos', 'charla']) if (c.j[k]) c.j[k].tomar = () => true;
    return c;
  }

  // Contesta todo lo que siga (escenas, textos, peleas) hasta que `listo()`. Devuelve lo que se vio, en orden.
  async function seguir(c, listo, visto = []) {
    while (!listo()) {
      const m = await c.hasta(['cinematica', 'dialogo', 'combate', 'viaje', 'cine_cierra', 'equipo_ok', 'historia', 'corrige', 'mochila', 'aviso', 'combate_fin'], 5000);
      if (m.t === 'cinematica') { visto.push(m.id); if (m.id !== 'ascensor') assert.ok(c.j.cine, 'el servidor la da por empezada'); c.enviar({ t: 'cine_fin' }); }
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

  // Se para junto a quien sea (un personaje de la historia, un entrenador o un transporte del proyecto), mirándolo
  // (o a un NPC, { mapa, npc: su número en la ROM }); mirando: hacia dónde conviene mirar, por orden
  async function irCon(c, quien, mirando = []) {
    const es = (o) => (quien.npc !== undefined ? h.cine.numero(o.n) === quien.npc && (!o.n.actor || h.visible(c.j, o.n.actor)) : [o.n.actor, o.n.ruta, o.n.clave].includes(quien));
    const { mapa } = quien.mapa ? quien : h.sitios.actores[quien] ?? { mapa: [...s.juego.mapas.values()].find((m) => s.juego.npcs.de(m).some((o) => o?.n?.ruta === quien || o?.n?.clave === quien)).id };
    const m = s.juego.mapas.get(mapa), lista = s.juego.npcs.de(m), i = lista.findIndex((o) => o?.n && es(o)), o = lista[i];
    assert.ok(o, `${JSON.stringify(quien)} no está en ${mapa}`);
    const lado = (k) => { const [dx, dy] = DIRECCIONES[k], n = m.mostradoresSet?.has((o.y + dy) * m.ancho + o.x + dx) ? 2 : 1; return [o.x + n * dx, o.y + n * dy]; }; // (o del otro lado de su mostrador)
    const d = [...mirando.map((k) => OPUESTA[k]), o.dir, 1, 2, 3, 4].find((k) => puedePisar(m, ...lado(k), 0) && !s.juego.npcs.en(m, ...lado(k), c.j));
    assert.ok(d, `no hay dónde pararse junto a ${quien} (${mapa} ${o.x},${o.y})`);
    let k = 0;
    do { // al entrar puede salir antes una escena suelta
      assert.ok(++k < 9, `con ${quien} no deja de salir ${c.j.cine?.id}`);
      if (c.j.cine) await escenasDespues(c, { id: quien });
      await pararse(c, mapa, ...lado(d), OPUESTA[d]);
    } while (c.j.cine);
    assert.deepEqual(casillaDeEnfrente(m, c.j.x, c.j.y, c.j.dir), [o.x, o.y]);
    return i;
  }
  async function hablarCon(c, quien, mirando) { const i = await irCon(c, quien, mirando); c.enviar({ t: 'hablar', i }); }

  // Hace que pase algo que no es un paso: ver una escena suelta ("e:<id>", con las que van antes) o ganarle a alguien ("t:<clave>")
  async function provocar(c, momento) {
    if (h.hecho(c.j, momento)) return;
    if (momento.startsWith('t:')) { fuerte(c.j); await hablarCon(c, momento.slice(2)); await seguir(c, () => h.hecho(c.j, momento) && !c.j.pelea); return; }
    const e = h.cine.porId.get(momento.slice(2)), id = e.cine[0].split('#')[0], d = h.cine.datos[id];
    if (/^[et]:/.test(e.desde ?? '')) await provocar(c, e.desde);
    if (h.hecho(c.j, momento) || c.j.cine) { /* salió sola */ } else if (e.actor || Number.isInteger(e.npc)) await hablarCon(c, e.actor ?? { mapa: d.mapa, npc: e.npc }, e.dir);
    else if (d.tipo === 'cas') await pisar(c, d.mapa, casillas(id)); else await pararse(c, d.mapa, ...casillas(id)[0], 1);
    await seguir(c, () => h.hecho(c.j, momento) && !c.j.cine);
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
      if (claves.some(([a, b]) => a === px && b === py) || !puedePisar(m, px, py, 0) || !puedePisar(m, x, y, 0) || s.juego.npcs.en(m, px, py, c.j) || s.juego.npcs.en(m, x, y, c.j)) continue;
      await pararse(c, mapa, px, py, d);
      c.enviar({ t: 'paso', x, y, dir: d });
      return;
    }
    throw new Error(`no hay por dónde pisar ${mapa} ${claves.join(' ')}`);
  }
  const casillas = (id) => Object.keys(h.cine.datos[id].claves).filter((k) => /^\d+,\d+$/.test(k)).map((k) => k.split(',').map(Number));

  // Después de un paso con pelea llega la escena de cuando ganas (el paso ya cuenta), o la de cuando eliges tu inicial
  async function escenasDespues(c, paso) {
    const r = {};
    for (let k = 0; k < 8; k++) {
      await espera(15);
      if (!c.j.cine && c.j.historiaEspera?.tipo === 'cine') { c.enviar({ t: 'historia_seguir' }); await espera(15); }
      if (!c.j.cine || (c.j.cine.paso && h.actuales(c.j)[0]?.id === c.j.cine.paso)) return r;
      r[`${paso.id}+${k}`] = [`${c.j.cine.id}#${c.j.cine.n}`];
      c.cola.length = 0; // (ya se vio: lo que llegue es de lo que sigue)
      c.enviar({ t: 'cine_fin' });
    }
    return r;
  }

  // Hace el paso que toca como lo haría quien juega: pisa donde empieza su escena, entra al mapa o le habla a su personaje.
  // Devuelve lo que se vio.
  async function hacerPaso(c, paso) {
    const hecho = () => c.j.historia.hechos.has(paso.id), d = h.cine.dePaso(paso), primero = paso.id === h.pasos.keys().next().value;
    if (hecho()) return [];
    let visto = [];
    if (!primero && !c.j.historiaEspera && !c.j.cine && !c.j.pelea) c.cola.length = 0;
    if (c.j.cine || c.j.historiaEspera || c.j.pelea) { /* ya empezó solo (sigue del anterior) */ } else if (primero) c.enviar({ t: 'historia_escena' });
    else if (paso.interaccion === 'reloj') { await pararse(c, '1.1', 5, 2, 2); c.enviar({ t: 'historia_reloj' }); } else if (paso.id === 'rescate') { /* sale solo */ }
    else {
      if (c.j.equipo.length && !paso.elegir) fuerte(c.j);
      if (paso.guia && paso.id !== 'liga') { const t = s.juego.proyectoDe(c.j).resumen.transportes.find((x) => x.clave === paso.guia); await pararse(c, t.destino.mapa, t.destino.x, t.destino.y, 2); await escenasDespues(c, paso); }
      if (hecho()) { /* al entrar */ } else if (d?.tipo === 'cas') await pisar(c, d.mapa, casillas(paso.cine[0].split('#')[0]));
      else if (d?.tipo === 'mapa') { if (!c.j.cine) await pararse(c, d.mapa, ...casillas(paso.cine[0].split('#')[0])[0], 1); }
      else if (paso.gimnasio) await hablarCon(c, `auto-gim-${paso.gimnasio}`);
      else if (paso.cuando) await provocar(c, paso.cuando);
      else if (paso.actores) { // uno que huye: se le habla al que se ve, cada vez por otro lado, hasta que se deja
        for (let k = 0; !hecho(); k++) {
          const quien = paso.actores.find((a) => h.visible(c.j, a));
          assert.ok(k < 20 && quien, `${paso.id}: no se deja (${quien})`);
          await hablarCon(c, quien, [1, 2, 3, 4].map((_, n) => ((n + k) % 4) + 1));
          visto = await seguir(c, () => hecho() || !h.visible(c.j, quien));
        }
      }
      else if (paso.viaje) await embarcar(c, 'auto-viaje-2', 'C. PORTUAL');
      else if (paso.llegar && !paso.actor) { const m = [...s.juego.mapas.values()].find((q) => q.lugar === paso.llegar && !q.interior); await pararse(c, m.id, ...m.inicio, 1); }
      else await hablarCon(c, paso.actor);
    }
    let r;
    try {
      const lider = paso.gimnasio && [...s.juego.mapas.values()].flatMap((m) => m.npcs ?? []).find((n) => n?.ruta === `auto-gim-${paso.gimnasio}`);
      if (lider?.medallaTras && !hecho()) { r = await seguir(c, () => h.hecho(c.j, `t:${lider.ruta}`) && !c.j.pelea); if (!hecho()) await provocar(c, lider.medallaTras); } // la medalla llega después (BLANCA llora)
      else r = await seguir(c, hecho);
    } catch (e) { e.message = `${paso.id}: ${e.message}`; throw e; }
    if (paso.gimnasio) assert.equal(s.juego.entrenadores.medallas(c.j).length, paso.gimnasio);
    return [...visto, ...r];
  }

  return Object.assign(v, { abrir, cerrar, cerrarTodos, conectar, seguir, pararse, irCon, hablarCon, embarcar, pisar, casillas, escenasDespues, hacerPaso });
}
