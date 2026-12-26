import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cargarDatos } from '../servidor/combate/datos.mjs';
import { validarEquipo, curvaDe } from '../servidor/combate/pokemon.mjs';
import { Cuentas } from '../servidor/cuentas.mjs';
import { crearServidor, PROTOCOLO } from '../servidor/servidor.mjs';
import { cargarHistoriaRegion, ponerActores, lugarDe } from '../servidor/historias.mjs';
import { cargarProyecto } from '../servidor/proyectos.mjs';
import { DIRECCIONES, OPUESTA, prepararMapa, puedePisar, casillaDeEnfrente } from '../publico/reglas.js';
import { expParaNivel } from '../publico/crecimiento.js';
import { recorrerRegion } from '../herramientas/alcance.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const APP = path.join(AQUI, '..');
const DATOS = path.join(APP, 'datos');
let indice = null;
try { indice = JSON.parse(fs.readFileSync(path.join(DATOS, 'indice.json'), 'utf8')); } catch { /* sin datos */ }
const leerMapa = (id) => JSON.parse(fs.readFileSync(path.join(DATOS, 'mapas', `${id}.json`), 'utf8'));
const leerJson = (...p) => JSON.parse(fs.readFileSync(path.join(APP, ...p), 'utf8'));
export function probarRegion(region) {
  const hayTodo = indice?.regiones?.[region] && fs.existsSync(path.join(APP, 'proyectos', region + '.json'));
  const datos = hayTodo ? cargarDatos(path.join(DATOS, 'combate')) : null;
  const sin = hayTodo && datos ? false : 'faltan datos/, los datos de combate o proyectos/';
  const crudo = leerJson('historia', region + '.json');
  const especie = (n) => datos.especies.findIndex((e) => e?.sel && e.n === n);
  const HM = { corte: 'HM01', golpe: 'HM06', fuerza: 'HM04', surf: 'HM03', cascada: 'HM07' };

  // Los mapas de la región tal como los arma el servidor: con su proyecto y los personajes de la historia
  function armarRegion() {
    const crudos = Object.entries(indice.mapas).filter(([, m]) => m.region === region).map(([id]) => leerMapa(id));
    const r = cargarProyecto(leerJson('proyectos', region + '.json'), { mapas: crudos, datos, sprites: indice.npcs ?? [] });
    const h = cargarHistoriaRegion(crudo, { proyecto: region, dirDatos: DATOS, datos });
    const puestos = ponerActores(crudos, h);
    for (const id of puestos.cambiados) r.mapasJson.set(id, JSON.stringify(crudos.find((m) => m.id === id)));
    return { crudos, r, h, puestos };
  }

  // ------------------------------------------------------------ el guion contra los mapas y los datos

  test('el guion de la región cuadra: personajes, combates, lugares, medallas y regalos', { skip: sin }, () => {
    const { crudos, r, h, puestos } = armarRegion();
    assert.deepEqual(puestos.avisos, []);
    const actores = h.guion.actores, pasos = h.guion.capitulos.flatMap((c) => c.pasos);
    assert.equal(Object.keys(h.sitios.actores).length, Object.keys(actores).length, 'todos quedaron en un mapa');
    assert.ok(h.sitios.puntos.casa, 'la casa (donde despiertas) es suelo libre');
    // capítulos en orden y pasos con id único
    assert.deepEqual(h.guion.capitulos.map((c) => c.n), h.guion.capitulos.map((_, k) => k));
    assert.equal(new Set(pasos.map((p) => p.id)).size, pasos.length);
    const ids = new Set(pasos.map((p) => p.id));
    const lugares = new Set(crudos.map((m) => lugarDe(m.nombre)));
    let gimnasio = 0;
    for (const p of pasos) {
      const que = ['actor', 'llegar', 'gimnasio', 'campeon', 'viaje'].filter((k) => p[k] !== undefined);
      assert.equal(que.length, 1, `${p.id}: un paso es de hablar, de llegar, de ganar una medalla, de ganar la liga o de hablarle a un transporte`);
      if (p.jefe) {
        assert.ok(especie(p.jefe.especie) > 0 && Number.isInteger(p.jefe.nivel), `${p.id}: el jefe ${p.jefe.especie} está en la ROM`);
        assert.ok(!p.pelea && !p.encuentro, `${p.id}: un jefe no es también otra pelea`);
      }
      assert.ok(typeof p.objetivo === 'string' && p.objetivo.length > 10, `${p.id} dice qué hacer`);
      if (p.actor) assert.ok(actores[p.actor], `${p.id}: ${p.actor} está en el guion`);
      if (p.llegar) assert.ok(lugares.has(p.llegar), `${p.id}: ${p.llegar} es un lugar de la región`);
      if (p.gimnasio) { assert.equal(p.gimnasio, gimnasio + 1, `${p.id}: las medallas van en orden`); gimnasio = p.gimnasio; }
      if (p.pelea) assert.ok(h.guion.equipos[p.pelea], `${p.id}: falta el equipo ${p.pelea}`);
      if (p.objetivo.includes('{HECHOS}')) assert.ok(p.grupo, `${p.id}: {HECHOS} solo en pasos de un grupo`);
      for (const o of p.da ?? []) assert.ok(datos.idObj([o].flat()[0]) > 0, `${p.id}: el objeto ${o} existe`);
    }
    for (const [id, a] of Object.entries(actores)) {
      if (a.fin) assert.ok(ids.has(a.fin), `${id}: se va después de ${a.fin}, que existe`);
      if (a.desde) assert.ok(ids.has(a.desde), `${id}: aparece después de ${a.desde}, que existe`);
      for (const [d, hasta] of a.ver ?? []) assert.ok(d <= hasta && hasta <= h.guion.capitulos.length, `${id}: capítulos ${d}-${hasta}`);
    }
    // Los niveles de los soldados y administradores no crecen siempre entre dos duelos.
    for (const [id, e] of Object.entries(h.guion.equipos)) {
      assert.ok(e.equipo.length >= 1 && e.equipo.length <= 6, id);
      for (const s of e.equipo) {
        if (s.especie !== 'INICIAL_RIVAL') assert.ok(especie(s.especie) > 0, `${id}: ${s.especie} está en la ROM`);
        assert.ok(Number.isInteger(s.nivel) && s.nivel >= 2 && s.nivel <= 100, `${id}: nivel ${s.nivel}`);
      }
    }
    assert.equal(gimnasio, 8);
    // cada MO del proyecto llega como regalo con la medalla que la pide (para no quedarse atorado en la historia)
    const mo = r.proyecto.mo ?? {};
    for (const [k, n] of Object.entries(mo)) assert.ok(h.region.regalos[n]?.includes(HM[k]), `la medalla ${n} regala la ${HM[k]} (${k})`);
    for (const l of Object.values(h.region.regalos)) for (const o of l) assert.ok(datos.idObj(o) > 0, `${o} existe`);
    // el clima: lugares de la región, climas que el navegador sabe pintar y pasos que existen
    const climas = ['lluvia', 'diluvio', 'tormenta', 'nieve', 'ceniza', 'arena', 'niebla', 'sombra', 'sequia', 'submarino', 'despejado'];
    for (const r of crudo.climas ?? []) {
      assert.ok(climas.includes(r.clima), `clima ${r.clima}`);
      for (const l of r.lugares ?? []) assert.ok(lugares.has(l), `clima: ${l} es un lugar de la región`);
      for (const p of [r.desde, r.hasta].filter(Boolean)) assert.ok(ids.has(p), `clima: el paso ${p} existe`);
    }
  });

  test('a cada personaje se le habla con las medallas de su capítulo y ninguno tapa el paso', { skip: sin }, () => {
    const { crudos, r, h } = armarRegion();
    const porId = new Map(crudos.map((m) => [m.id, prepararMapa(m)]));
    const mo = r.proyecto.mo ?? {};
    const m0 = porId.get(indice.regiones[region].inicio);
    const alcance = (k, conActores) => recorrerRegion(porId, [m0.id, ...m0.inicio],
      (id, x, y) => porId.get(id).npcs.some((n) => n && n.x === x && n.y === y && n.mov !== 'pasear' && !(n.mo && (mo[n.mo] ?? 0) <= k) && (conActores || !n.actor)),
      { surf: (mo.surf ?? 0) <= k, cascada: (mo.cascada ?? 0) <= k }, (r.proyecto.transportes || []).filter((t) => (t.requiere ?? 0) <= k));
    // las medallas que tienes al llegar a cada personaje: las del gimnasio anterior a su paso (o, si no tiene paso, las
    // que tienes al empezar el primer capítulo en el que se ve)
    const medallas = new Map(), alEmpezar = [];
    let k = 0;
    for (const c of h.guion.capitulos) { alEmpezar[c.n] = k; for (const p of c.pasos) { if (p.actor && !medallas.has(p.actor)) medallas.set(p.actor, k); if (p.gimnasio) k = p.gimnasio; } }
    for (const [id, a] of Object.entries(h.guion.actores)) if (!medallas.has(id) && a.ver) medallas.set(id, alEmpezar[a.ver[0][0]] ?? 0);
    for (const n of new Set([0, ...medallas.values(), 8])) {
      const sinEllos = alcance(n, false), conEllos = alcance(n, true);
      for (const [id, ya] of sinEllos) {
        const m = porId.get(id), con = conEllos.get(id) ?? new Set();
        const perdidas = [...ya].filter((q) => !con.has(q) && !m.npcs.some((o) => o?.actor && o.y * m.ancho + o.x === q));
        assert.deepEqual(perdidas, [], `con ${n} medallas, los personajes tapan casillas de ${m.nombre} (${id})`);
      }
    }
    for (const [id, a] of Object.entries(h.sitios.actores)) {
      const n = medallas.get(id) ?? 0, m = porId.get(a.mapa), ya = alcance(n, true).get(a.mapa) ?? new Set();
      assert.ok(Object.values(DIRECCIONES).some(([dx, dy]) => ya.has((a.y + dy) * m.ancho + a.x + dx)), `a ${id} (${m.nombre}) se llega con ${n} medallas`);
    }
  });

  let s, puerto, cuentas, historia;
  const pases = {};

  before(async () => {
    if (sin) return;
    cuentas = new Cuentas({ scryptOpciones: { N: 1024, r: 8, p: 1 } });
    const limites = cuentas.limites.bind(cuentas);
    cuentas.limites = (ip) => { const l = limites(ip); l.intentos.tomar = () => true; return l; };
    for (const [i, n] of ['Ana', 'Beto', 'Caro', 'Dani'].entries()) {
      pases[n] = (await cuentas.crear(n, 'secreto1', { base: 'chica', colores: {} }, `10.0.5.${i + 1}`)).token;
    }
    const { crudos, r, h } = armarRegion();

    const proyectos = [{ id: region, nombre: r.proyecto.nombre, mapasJson: r.mapasJson, resumen: r.proyecto, region, nombreRegion: crudo.nombre, inicio: indice.regiones[region].inicio, historia: h }];
    s = crearServidor({
      puerto: 0, host: '127.0.0.1', mapa: crudos.find((m) => m.id === indice.regiones[region].inicio), mapas: crudos, max: 8,
      personajes: ['chica'], cuentas, combate: datos, log: () => {}, opcionesPelea: { encuentro: 0 }, proyectos,
    });
    puerto = await s.escuchar();
    historia = s.juego.historias.get(region);
    for (const m of s.juego.mapas.values()) for (const o of s.juego.npcs.de(m)) if (o) o.pausa = performance.now() + 600000; // nadie se mueve solo
  });
  after(() => s?.cerrar());
  const abiertos = new Set();
  afterEach(async () => {
    for (const c of [...abiertos]) { c.ws.close(); await c.cerrado; }
    await new Promise((ok) => setTimeout(ok, 50));
  });

  async function conectar(nombre, { invitado = false, region: destino = region } = {}) {
    const ws = new WebSocket(`ws://127.0.0.1:${puerto}/ws`);
    const cola = [], esperas = [], vistos = [];
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      vistos.push(m.t === 'dialogo' ? `dialogo(${m.textos.at(-1).slice(0, 40)})` : m.t);
      if (vistos.length > 14) vistos.shift();
      const w = esperas.shift();
      if (w) w(m); else cola.push(m);
    };
    const cerrado = new Promise((ok) => ws.addEventListener('close', ok));
    await new Promise((ok, mal) => { ws.onopen = ok; ws.onerror = mal; });
    const c = {
      ws, cerrado, cola, vistos,
      enviar: (m) => ws.send(JSON.stringify(m)),
      recibir: (ms = 4000) => (cola.length ? Promise.resolve(cola.shift()) : new Promise((ok, mal) => {
        const t = setTimeout(() => mal(new Error('no llegó ningún mensaje')), ms);
        esperas.push((m) => { clearTimeout(t); ok(m); });
      })),
      async hasta(tipos, ms = 4000, cumple = () => true) {
        const lista = [tipos].flat(), fin = Date.now() + ms;
        for (;;) {
          if (Date.now() > fin) throw new Error(`no llegó ningún "${lista.join('/')}" (llegó: ${vistos.join(', ')})`);
          const m = await this.recibir(Math.max(1, fin - Date.now())).catch(() => null);
          if (m && lista.includes(m.t) && cumple(m)) return m;
        }
      },
    };
    abiertos.add(c);
    cerrado.then(() => abiertos.delete(c));
    c.enviar(invitado ? { t: 'hola', v: PROTOCOLO, nombre, personaje: 'chica' } : { t: 'hola', v: PROTOCOLO, modo: 'pase', pase: pases[nombre] });
    let m = await c.hasta(['elige_region', 'bienvenida']);
    if (m.t === 'elige_region') { c.enviar({ t: 'region', region: destino }); m = await c.hasta('bienvenida'); }
    c.yo = m;
    c.j = s.juego.jugadores.get(m.id);
    for (const k of ['mensajes', 'acciones', 'viajes', 'pasos', 'charla']) if (c.j[k]) c.j[k].tomar = () => true;
    return c;
  }

  async function cerrar(c) { c.ws.close(); await c.cerrado; await new Promise((ok) => setTimeout(ok, 50)); }

  // Pararse junto a alguien (mirándolo) y hablarle. actor: de la historia; clave: entrenador o transporte del proyecto
  async function hablarCon(c, quien, enMapa = null) {
    const esActor = Boolean(historia.sitios.actores[quien]);
    const mapa = enMapa ?? (esActor ? historia.sitios.actores[quien].mapa : [...s.juego.mapas.values()].find((m) => s.juego.npcs.de(m).some((o) => o?.n?.ruta === quien || o?.n?.clave === quien)).id);
    const m = s.juego.mapas.get(mapa), lista = s.juego.npcs.de(m);
    const i = enMapa ? quien : lista.findIndex((o) => (esActor ? o?.n?.actor === quien : o?.n?.ruta === quien || o?.n?.clave === quien));
    assert.ok(i >= 0, `${quien} está en ${mapa}`);
    const o = lista[i];
    const lados = [o.dir, 1, 2, 3, 4].map((d) => [DIRECCIONES[d], d]);
    const [[dx, dy], d] = lados.find(([[ax, ay]]) => puedePisar(m, o.x + ax, o.y + ay, 0) && !s.juego.npcs.en(m, o.x + ax, o.y + ay, c.j));
    s.juego.teletransportar(c.j, mapa, o.x + dx, o.y + dy, OPUESTA[d]);
    await c.hasta('viaje');
    assert.deepEqual(casillaDeEnfrente(m, c.j.x, c.j.y, c.j.dir), [o.x, o.y]);
    c.enviar({ t: 'hablar', i });
    return c.hasta('dialogo');
  }

  // Juega un combate eligiendo siempre el primer movimiento que se pueda; devuelve el combate_fin
  async function pelear(c, primero = null) {
    let pide = (primero ?? await c.hasta('combate', 6000)).pide; // la primera jugada viene con el combate
    for (let k = 0; k < 600; k++) {
      if (pide) {
        c.enviar(pide.tipo === 'cambio' ? { t: 'accion', a: { tipo: 'cambio', i: pide.equipo.findIndex((x) => x.ok) } }
          : { t: 'accion', a: { tipo: 'mov', i: pide.movs.map((x, i) => x.ok ? i : -1).filter(i => i >= 0)[k % pide.movs.filter(x => x.ok).length] ?? 0 } });
        pide = null;
      }
      const m = await c.recibir(6000).catch(() => { throw new Error(`la pelea se trabó (llegó: ${c.vistos.join(', ')})`); });
      if (m.t === 'combate_pide') pide = m.pide;
      if (m.t === 'combate_fin') return m;
    }
    throw new Error('el combate no terminó');
  }


  // El equipo de ensayo permite probar todas las resoluciones sin depender del entrenamiento ni del azar.
  function prepararCombate(j) {
    j.equipo = ['Rayquaza', 'Mewtwo', 'Groudon', 'Kyogre', 'Garchomp', 'Miraidon'].map((nombre) => {
      const sp = especie(nombre);
      const movimientos = [...datos.aprende[sp]].filter((m) => ['Dragon Claw','Earthquake','Psychic','Surf','Thunderbolt','Crunch','Ice Beam','Flamethrower','Aura Sphere'].includes(datos.mov(m)?.en)).slice(0,4);
      const r = validarEquipo(datos, [{ especie: sp, nivel: 100, exp: expParaNivel(curvaDe(datos.especie(sp)), 100),
        movimientos, habilidad: 0, objeto: 0, tera: 0, naturaleza: 0, ivs: Array(6).fill(31), evs: Array(6).fill(0) }]);
      assert.ok(!r.error, nombre + ' ' + r.error);
      return r.equipo[0];
    });
  }

  async function combatir(c, clave) {
    prepararCombate(c.j);
    const d = await hablarCon(c, clave);
    assert.ok(d.seguir, clave + ' ' + d.textos[0]);
    c.enviar({ t: 'historia_seguir' });
    assert.equal((await pelear(c)).ganador, 0, clave);
  }

  async function navegar(c, clave, destino) {
    let d = await hablarCon(c, clave);
    if (!d.seguir) d = await c.hasta('dialogo');
    assert.equal(d.seguir, true, clave);
    c.enviar({ t: 'historia_seguir' });
    assert.equal((await c.hasta('viaje')).mapa, destino);
  }


  test(region + ' por WebSocket, desde casa hasta la Liga con reconexión y un vecino independiente', { skip: sin }, async () => {
    let a = await conectar('Ana');
    const otro = await conectar('Dani');
    assert.equal(a.yo.mapa, crudo.puntos.casa.mapa);
    assert.equal(a.yo.escena.id, 'despertar');
    a.enviar({ t: 'historia_escena' });
    await a.hasta('dialogo');
    await a.hasta('historia');
    const liga = s.juego.proyectoDe(a.j).resumen.entrenadores.filter(e => e.tipo === 'liga');
    for (const paso of [...historia.pasos.values()].slice(1)) {
      assert.equal(historia.actuales(a.j)[0]?.id, paso.id);
      if (paso.actor) {
        assert.ok(historia.visible(a.j, paso.actor), paso.id);
        assert.ok(historia.puedeEntrar(a.j, s.juego.mapas.get(crudo.actores[paso.actor].mapa)), paso.id);
      }
      if (paso.elegir) {
        const d = await hablarCon(a, paso.actor);
        assert.equal(d.iniciales[0][0], crudo.primera);
        assert.deepEqual(d.opciones, region === 'kanto' ? ['Bulbasaur','Charmander','Squirtle'] : ['Chikorita','Cyndaquil','Totodile']);
        a.enviar({ t: 'historia_seguir', pagina: 0, bola: 0 });
        assert.equal((await a.hasta('equipo_ok')).equipo[0].especie, especie(d.opciones[0]));
        assert.equal(a.j.historia.rival, especie(d.opciones[1]));
        assert.equal(historia.equipoRival('primer-duelo', a.j).sets.at(-1).especie, especie(d.opciones[1]));
        await cerrar(a);
        a = await conectar('Ana');
        assert.equal(a.yo.escena, undefined);
        assert.equal(a.j.equipo.length, 1);
        assert.equal(otro.j.equipo.length, 0);
        assert.equal(historia.actuales(otro.j)[0].id, 'mudanza');
      } else if (paso.campeon) {
        await navegar(a, 'auto-guardia-1', liga[0].mapa);
        for (const t of liga) {
          if (region === 'kanto' && t.campeon) {
            const def = historia.guion.variantesLiga[t.clave];
            assert.equal(def.Charmander.sets.at(-1).especie, especie('Charizard'));
            assert.equal(def.Bulbasaur.sets.at(-1).especie, especie('Venusaur'));
            assert.equal(t.equipo.at(-1).especie, especie('Blastoise'));
          }
          assert.equal(a.j.mapa, t.mapa);
          await combatir(a, t.clave);
          await a.hasta('dialogo', 4000, m => m.seguir);
          a.enviar({ t: 'historia_seguir' });
          assert.equal((await a.hasta('viaje')).mapa, t.luego.mapa);
        }
      } else if (paso.gimnasio) {
        const id = 'auto-gim-' + paso.gimnasio;
        const lider = s.juego.proyectoDe(a.j).resumen.entrenadores.find(e => e.clave === id);
        assert.ok(historia.puedeEntrar(a.j, s.juego.mapas.get(lider.mapa)), id);
        await combatir(a, id);
        assert.equal(s.juego.entrenadores.medallas(a.j).at(-1), lider.medalla);
        for (const o of historia.regalosDe(paso.gimnasio)) assert.ok(a.j.mochila.has(o));
      } else if (paso.pelea || paso.encuentro) {
        if (paso.id === 'petrel') await navegar(a, 'paso-johto-1', '35.21');
        if (paso.id === 'subterraneo') await navegar(a, 'paso-johto-3', '34.87');
        await combatir(a, paso.actor);
      } else await hablarCon(a, paso.actor);
      assert.ok(a.j.historia.hechos.has(paso.id), paso.id);
    }
    const g = cuentas.cuenta('Ana').proyectos[region];
    assert.equal(g.liga, true);
    assert.equal(g.historia.hechos.length, historia.pasos.size);
    assert.equal(g.medallas.length, 8);
    await cerrar(a);
    const regreso = await conectar('Ana');
    assert.equal(regreso.yo.historia.titulo, 'Hall de la Fama');
  });

  test(region + ' conserva un guardado anterior con cuatro medallas', { skip: sin }, async () => {
    const cuenta = cuentas.cuenta('Caro'), anterior = {cap: 5, inicial:'Pikachu', hechos:['p0-inicial']};
    const medallas = Object.keys(crudo.equivalencias).slice(0,4);
    prepararCombate(cuenta);
    cuenta.proyectos = { [region]: {historia: anterior, medallas} };
    const c = await conectar('Caro');
    assert.equal(c.j.historia.cap, 5);
    assert.ok(c.j.historia.hechos.has('medalla-4'));
    assert.deepEqual(s.juego.entrenadores.medallas(c.j), Object.values(crudo.equivalencias).slice(0,4));
    await cerrar(c);
    assert.deepEqual(cuenta.proyectos[region].historiaAnterior, anterior);
  });
  if (region === 'kanto') {
  test('Kanto tiene quién atienda: una enfermera en cada Centro Pokémon y dependientes en las tiendas', { skip: sin }, () => {
    const centros = new Set(), tiendas = new Set();
    for (const [id, m] of Object.entries(indice.mapas)) {
      if (m.region !== 'kanto') continue;
      const npcs = leerMapa(id).npcs ?? [];
      if (npcs.some((n) => n?.enfermera)) centros.add(m.nombre);
      if (npcs.some((n) => n?.tienda)) tiendas.add(m.nombre);
      for (const n of npcs) if (n) assert.ok(n.s >= 0 && n.s < indice.npcs.length, `${id}: su sprite está en la hoja`);
    }
    for (const c of ['Ciudad Verde', 'Ciudad Plateada', 'Ciudad Celeste', 'Pueblo Lavanda', 'Ciudad Carmín', 'Ciudad Azulona', 'Ciudad Fucsia', 'Isla Canela', 'Ciudad Azafrán', 'Meseta Añil']) {
      assert.ok(centros.has(c), `${c} tiene Centro Pokémon`);
    }
    for (const c of ['Ciudad Verde', 'Ciudad Plateada', 'Ciudad Celeste', 'Ciudad Carmín', 'Ciudad Fucsia', 'Ciudad Azafrán']) assert.ok(tiendas.has(c), `${c} tiene tienda`);
  });

  test('el Centro Pokémon de CIUDAD VERDE cura y su tienda vende', { skip: sin }, async () => {
    const b = await conectar('Beto');
    prepararCombate(b.j);
    b.j.equipo[0].ps = 1;
    const centro = s.juego.mapas.get('38.1');
    const enf = centro.npcs.findIndex((n) => n?.enfermera);
    const d = await hablarCon(b, enf, '38.1');
    assert.match(d.textos[0], /CENTRO POKéMON/);
    assert.deepEqual(d.opciones, ['SÍ', 'NO']);
    b.enviar({ t: 'historia_seguir', opcion: 0 });
    await b.hasta('dialogo');
    assert.equal(b.j.equipo[0].ps, undefined, 'curado');
    const tienda = s.juego.mapas.get('38.0');
    const t = await (async () => {
      const i = tienda.npcs.findIndex((n) => n?.tienda);
      const o = s.juego.npcs.de(tienda)[i];
      const lados = [1, 2, 3, 4].map((dd) => [DIRECCIONES[dd], dd]);
      for (const [[dx, dy], dd] of lados) {
        for (const k of [1, 2]) {
          const x = o.x + dx * k, y = o.y + dy * k;
          if (!puedePisar(tienda, x, y, 0)) continue;
          s.juego.teletransportar(b.j, '38.0', x, y, OPUESTA[dd]);
          await b.hasta('viaje');
          const [fx, fy] = casillaDeEnfrente(tienda, b.j.x, b.j.y, b.j.dir);
          if (fx === o.x && fy === o.y) { b.enviar({ t: 'hablar', i }); return b.hasta('tienda'); }
        }
      }
      throw new Error('no llegué al mostrador');
    })();
    assert.ok(t.venta.some(([id]) => id === datos.idObj('Poké Ball')), 'vende POKé BALLS');
  });

  }

}
