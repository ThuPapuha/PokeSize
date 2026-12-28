// Lo que tienen que cumplir Kanto y Johto (kanto.test.mjs y johto.test.mjs): que su guion cuadre con los mapas y los datos, y
// que la historia se juegue completa por el protocolo, con las cinemáticas de la ROM, hasta el HALL DE LA FAMA.
// Que se llegue a cada cosa en su momento lo revisa cierres.test.mjs.
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ponerActores, cargarHistoriaRegion, lugarDe } from '../servidor/historias.mjs';
import { cargarProyecto } from '../servidor/proyectos.mjs';
import { DIRECCIONES, OPUESTA, puedePisar, casillaDeEnfrente, celda } from '../publico/reglas.js';
import { regionViva, datos, especie, fuerte, indice, leerJson, DATOS } from './regionViva.mjs';

const leerMapa = (id) => leerJson('datos', 'mapas', `${id}.json`);
const HM = { corte: 'HM01', golpe: 'HM06', fuerza: 'HM04', surf: 'HM03', cascada: 'HM07', vuelo: 'HM02' };

// iniciales: los tres de la región (planta, fuego, agua); fama: { mapa } donde quedas después del HALL DE LA FAMA
export function probarRegion(region, { iniciales, fama }) {
  const v = regionViva(region), { sin, conectar, cerrar, seguir, hablarCon, irCon, pararse, escenasDespues, hacerPaso } = v;
  const crudo = leerJson('historia', `${region}.json`);
  let s, historia;
  before(async () => { ({ s, h: historia } = await v.abrir()); });
  after(() => s?.cerrar());
  afterEach(() => v.cerrarTodos());

  // Los mapas de la región tal como los arma el servidor: con su proyecto y los personajes de la historia
  function armarRegion() {
    const crudos = Object.entries(indice.mapas).filter(([, m]) => m.region === region).map(([id]) => leerMapa(id));
    const r = cargarProyecto(leerJson('proyectos', `${region}.json`), { mapas: crudos, datos, sprites: indice.npcs ?? [] });
    const h = cargarHistoriaRegion(crudo, { proyecto: region, dirDatos: DATOS, datos });
    return { crudos, r, h, puestos: ponerActores(crudos, h) };
  }

  test('el guion de la región cuadra: personajes, combates, lugares, medallas y regalos', { skip: sin }, () => {
    const { crudos, r, h, puestos } = armarRegion();
    assert.deepEqual(puestos.avisos, []);
    const actores = h.guion.actores, pasos = h.guion.capitulos.flatMap((c) => c.pasos);
    assert.deepEqual(Object.keys(actores).filter((id) => !h.sitios.actores[id] && !actores[id].soloTexto), [], 'todos quedaron en un mapa');
    // (los que esperan a un grupo de escenas, como el ladrón de CIUDAD CELESTE, se quedaban fuera sin avisar)
    const gente = fs.existsSync(path.join(DATOS, 'gente.json')) ? leerJson('datos', 'gente.json').regiones?.[region]?.actores ?? {} : {};
    assert.deepEqual(Object.keys(gente).filter((id) => !actores[id]), [], 'toda la gente de la ROM que cambia con la historia está');
    assert.ok(h.sitios.puntos.casa, 'la casa (donde despiertas) es suelo libre');
    // capítulos en orden y pasos con id único
    assert.deepEqual(h.guion.capitulos.map((c) => c.n), h.guion.capitulos.map((_, k) => k));
    assert.equal(new Set(pasos.map((p) => p.id)).size, pasos.length);
    const ids = new Set(pasos.map((p) => p.id)), escenas = new Map((h.region.escenas ?? []).map((e) => [e.id, e]));
    for (const e of h.region.escenas ?? []) if (e.grupo) escenas.set(e.grupo, e);
    const claves = new Set(r.proyecto.entrenadores.map((t) => t.clave)), hechos = new Set(crudos.map((m) => m.acertijo?.hecho).filter(Boolean).map((k) => `a:${k}`));
    // un momento de la historia: un paso, una escena suelta (e:), un entrenador vencido (t:) o un acertijo hecho (a:); con | cualquiera de varios, con & todos
    const existe = (m) => m.split(/[|&]/).every((k) => (k.startsWith('e:') ? escenas.has(k.slice(2)) : k.startsWith('t:') ? claves.has(k.slice(2)) : k.startsWith('a:') ? hechos.has(k) : ids.has(k)));
    const lugares = new Set(crudos.map((m) => lugarDe(m.nombre)));
    let gimnasio = 0;
    for (const p of pasos) {
      const que = ['actor', 'llegar', 'gimnasio', 'campeon', 'viaje', 'cuando'].filter((k) => p[k] !== undefined);
      assert.equal(que.length, 1, `${p.id}: un paso es de hablar, de llegar, de ganar una medalla, de ganar la liga, de hablarle a un transporte o de que pase algo`);
      if (p.cuando) assert.ok(existe(p.cuando), `${p.id}: ${p.cuando}`);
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
      for (const m of [a.fin, a.desde, ...(a.charlas ?? []).map((c) => c.desde)].filter(Boolean)) assert.ok(existe(m), `${id}: ${m} existe`);
      for (const [d, hasta] of a.ver ?? []) assert.ok(d <= hasta && hasta <= h.guion.capitulos.length, `${id}: capítulos ${d}-${hasta}`);
    }
    for (const e of h.region.escenas ?? []) {
      assert.ok(h.region.cinematicas.escenas[[e.cine ?? e.id].flat()[0].split('#')[0]], `escena ${e.id}: está en datos/cinematicas.json`);
      for (const m of [e.desde, e.hasta].filter(Boolean)) assert.ok(existe(m), `escena ${e.id}: ${m} existe`);
      if (e.actor) assert.ok(actores[e.actor], `escena ${e.id}: ${e.actor} está en el guion`);
      if (e.reta) assert.ok(claves.has(e.reta), `escena ${e.id}: ${e.reta} es un entrenador`);
    }
    for (const p of pasos) if (p.cine) assert.ok([p.cine].flat().every((c) => h.region.cinematicas.escenas[c.split('#')[0]]), `${p.id}: sus escenas existen`);
    for (const t of r.proyecto.entrenadores) for (const m of [t.desde, t.fin].filter(Boolean)) assert.ok(existe(m), `${t.clave}: ${m} existe`);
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

  test(`${region} por el protocolo, de casa al HALL DE LA FAMA, con reconexión y un vecino aparte`, { skip: sin, timeout: 120000 }, async () => {
    let a = await conectar('Ana');
    const otro = await conectar('Dani'), visto = {};
    assert.equal(a.yo.mapa, crudo.puntos.casa.mapa);
    assert.equal(a.yo.escena.id, 'despertar');
    for (const paso of historia.pasos.values()) {
      if (paso.gimnasio && historia.hecho(a.j, paso.id)) { // su medalla llegó con el paso de antes (DÉBORA, después de la GUARIDA DRAGÓN)
        assert.equal(leerJson('proyectos', `${region}.json`).entrenadores.find((t) => t.clave === `auto-gim-${paso.gimnasio}`).medallaTras, [...historia.pasos.keys()][[...historia.pasos.keys()].indexOf(paso.id) - 1]);
        continue;
      }
      assert.equal(historia.actuales(a.j)[0]?.id, paso.id);
      if (paso.campeon) break;
      visto[paso.id] = await hacerPaso(a, paso);
      Object.assign(visto, await escenasDespues(a, paso));
      for (const [o] of historia.objetosDe(paso)) assert.ok(a.j.mochila.has(datos.idObj(o)), `${paso.id} da ${o}`);
      if (paso.gimnasio) for (const o of historia.regalosDe(paso.gimnasio)) assert.ok(a.j.mochila.has(o), `la medalla ${paso.gimnasio} regala ${o}`);
      if (!paso.elegir) continue;
      assert.deepEqual(historia.iniciales[0].especies, iniciales.map(especie));
      assert.equal(a.j.equipo[0].especie, especie(iniciales[1]));
      assert.equal(a.j.historia.rival, especie(iniciales[2]));
      await cerrar(a);
      a = await conectar('Ana');
      assert.equal(a.yo.escena, undefined);
      assert.equal(a.j.equipo.length, 1);
      assert.equal(otro.j.equipo.length, 0);
      assert.equal(historia.actuales(otro.j)[0].id, 'mudanza');
    }
    // lo que se vio en cada paso con cinemática empieza por la suya
    for (const paso of historia.pasos.values()) if (historia.cine.dePaso(paso) && !paso.campeon) assert.equal(visto[paso.id].find((x) => /#/.test(x))?.split('#')[0], paso.cine[0].split('#')[0], paso.id);

    // la liga: el guardia, las cuatro salas, el campeón y el HALL DE LA FAMA
    const liga = s.juego.proyectoDe(a.j).resumen.entrenadores.filter((e) => e.tipo === 'liga'), final = [];
    fuerte(a.j);
    a.cola.length = 0;
    await hablarCon(a, 'auto-guardia-1');
    await seguir(a, () => a.j.mapa === liga[0].mapa);
    for (const t of liga) {
      const ya = () => (t.campeon ? a.j.historia.hechos.has('liga') : a.j.mapa === t.luego.mapa);
      assert.equal(a.j.mapa, t.mapa);
      await seguir(a, () => !a.j.cine, final); // la de entrar a su sala
      if (!a.j.pelea) { // caminando, sin volver a entrar
        Object.assign(a.j, { x: t.x, y: t.y + 1, dir: 2, elev: celda(s.juego.mapaDe(a.j), t.x, t.y + 1) & 15 });
        a.enviar({ t: 'hablar', i: s.juego.npcs.de(s.juego.mapaDe(a.j)).findIndex((o) => o?.n?.ruta === t.clave) });
      }
      await seguir(a, ya, final);
      fuerte(a.j);
    }
    await escenasDespues(a, { id: 'fama' });
    assert.equal(final.filter((x) => x === 'pelea').length, 5, final.join(' '));
    assert.equal(a.j.mapa, fama);
    const g = v.cuentas.cuenta('Ana').proyectos[region];
    assert.equal(g.liga, true);
    assert.equal(g.historia.hechos.length, historia.pasos.size);
    assert.equal(g.medallas.length, 8);
    await cerrar(a);
    const regreso = await conectar('Ana');
    assert.equal(regreso.yo.historia.titulo, crudo.fin.titulo);
  });

  test(`${region}: tu rival lleva en cada pelea al que le gana al tuyo`, { skip: sin }, () => {
    const con = Object.entries(historia.guion.equipos).filter(([, e]) => e.variantes || e.equipo?.some((p) => p.especie === 'INICIAL_RIVAL'));
    assert.ok(con.length >= 4);
    for (const n of iniciales) {
      const j = { personaje: 'chica', historia: { rival: especie(n) } }, linea = new Set([especie(n)]);
      for (const sp of linea) for (const e of datos.especie(sp)?.ev ?? []) linea.add(e[2]);
      for (const [id] of con) assert.ok(historia.equipoRival(id, j).sets.some((p) => linea.has(p.especie)), `${id} con ${n}`);
    }
  });

  test(region + ' conserva un guardado anterior con cuatro medallas', { skip: sin }, async () => {
    await cerrar(await conectar('Caro'));
    const cuenta = v.cuentas.cuenta('Caro'), anterior = {cap: 5, inicial:'Pikachu', hechos:['p0-inicial']};
    const medallas = Object.keys(crudo.equivalencias).slice(0,4);
    fuerte(cuenta);
    cuenta.proyectos = { [region]: {historia: anterior, medallas} };
    const c = await conectar('Caro');
    assert.equal(c.j.historia.cap, 5);
    assert.ok(c.j.historia.hechos.has('medalla-4'));
    assert.deepEqual(s.juego.entrenadores.medallas(c.j), Object.values(crudo.equivalencias).slice(0,4));
    await cerrar(c);
    assert.deepEqual(cuenta.proyectos[region].historiaAnterior, anterior);
  });

  if (region !== 'kanto') return;

  // Le habla al NPC i de ese mapa, desde el otro lado de su mostrador si lo tiene
  async function enMostrador(c, id, i) {
    const m = s.juego.mapas.get(id), o = s.juego.npcs.de(m)[i];
    for (const [d, [dx, dy]] of Object.entries(DIRECCIONES)) for (const k of [1, 2]) {
      const x = o.x + dx * k, y = o.y + dy * k;
      if (!puedePisar(m, x, y, 0)) continue;
      await pararse(c, id, x, y, OPUESTA[d]);
      if (casillaDeEnfrente(m, c.j.x, c.j.y, c.j.dir).join() === `${o.x},${o.y}`) { c.enviar({ t: 'hablar', i }); return; }
    }
    throw new Error('no llegué al mostrador');
  }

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
    fuerte(b.j);
    b.j.equipo[0].ps = 1;
    const centro = s.juego.mapas.get('38.1');
    const enf = centro.npcs.findIndex((n) => n?.enfermera);
    b.cola.length = 0;
    await enMostrador(b, '38.1', enf);
    const d = await b.hasta('dialogo');
    assert.match(d.textos[0], /CENTRO POKéMON/);
    assert.deepEqual(d.opciones, ['SÍ', 'NO']);
    b.enviar({ t: 'historia_seguir', opcion: 0 });
    await b.hasta('dialogo');
    assert.equal(b.j.equipo[0].ps, undefined, 'curado');
    const tienda = s.juego.mapas.get('38.0');
    await enMostrador(b, '38.0', tienda.npcs.findIndex((n) => n?.tienda));
    const t = await b.hasta('tienda');
    assert.ok(t.venta.some(([id]) => id === datos.idObj('Poké Ball')), 'vende POKé BALLS');
  });

  test('los ascensores: eliges piso, tiembla y sales por su puerta; el de la GUARIDA pide su llave', { skip: sin }, async () => {
    const c = await conectar('Beto'), h = c.j.historia;
    fuerte(c.j);
    for (const p of historia.pasos.values()) { if (p.id === 'llave-ascensor') { h.cap = p.cap; break; } h.hechos.add(p.id); }
    c.cola.length = 0;
    await hablarCon(c, 'ascensor-rocket');
    assert.match((await c.hasta('dialogo')).textos[0], /llave/);
    h.hechos.add('llave-ascensor');
    await hablarCon(c, 'ascensor-rocket');
    const d = await c.hasta('dialogo');
    assert.deepEqual(d.opciones, ['S1', 'S2', 'S4', 'SALIR']);
    c.enviar({ t: 'historia_seguir', opcion: 2 });
    assert.equal((await c.hasta('cinematica')).id, 'ascensor');
    c.enviar({ t: 'cine_fin' });
    await c.hasta('cine_cierra');
    const m = s.juego.mapaDe(c.j), i = m.warps.findIndex((w) => w.a === '*');
    assert.ok(i >= 0);
    assert.deepEqual(c.j.vuelta, { mapa: '36.45', warp: s.juego.mapas.get('36.45').warps.findIndex((w) => w.a === '36.46') });
  });
}
