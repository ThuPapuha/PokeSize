// Las ISLAS SETE: los barcos se abren con la historia, la historia de CELIO se puede hacer entera y sus acertijos se resuelven.
import test from 'node:test';
import assert from 'node:assert/strict';
import { regionViva, leerJson, datos, fuerte } from './regionViva.mjs';
import { DIRECCIONES, prepararMapa, pasoPosible, puedePisar, celda, salidaHacia } from '../publico/reglas.js';

const v = regionViva('kanto'), { sin } = v, mapa = (id) => prepararMapa(leerJson('datos', 'mapas', `${id}.json`)), PASOS = Object.entries(DIRECCIONES).map(([k, [dx, dy]]) => [Number(k), dx, dy]);
test.after(async () => { await v.cerrarTodos?.(); await v.s?.cerrar?.(); });

const darMedallas = (j, n) => { const p = v.s.juego.entrenadores.progreso(j); p.medallas = Array.from({ length: n }, (_, k) => `m${k + 1}`); for (let k = 1; k <= n; k++) p.vencidos.add(`auto-gim-${k}`); };

// Alguien con los capítulos hechos hasta ahí (todos, o hasta un paso) y sin nada de las islas
async function llegado(nombre, hasta = null) {
  if (!v.s) await v.abrir();
  const c = await v.conectar(nombre), q = c.j.historia, h = v.h;
  await v.escenasDespues(c, { id: nombre });
  c.j.cine = null; c.j.historiaEspera = null; c.j.escena = null;
  q.hechos.clear();
  for (const cap of h.guion.capitulos) for (const p of cap.pasos) { if (hasta && q.hechos.has(hasta)) break; q.cap = cap.n; q.hechos.add(p.id); }
  if (!hasta) q.cap = h.guion.capitulos.length;
  const medallas = [...q.hechos].filter((k) => /^medalla-/.test(k)).length;
  darMedallas(c.j, medallas);
  for (const e of h.cine.escenas) if (!e.siempre && !/sete|celio|rubi|zafiro|pedrita|moteros|muestra|bill-vuelve|contrasena|consu|lorelei|azul-quarta/.test(e.id) && !e.actor?.startsWith('legendario-') && !e.actor?.startsWith('cama')) q.escenas.add(e.id);
  fuerte(c.j);
  c.cola.length = 0;
  return c;
}
const destinos = async (c) => { await v.hablarCon(c, 'barco-carmin'); const m = await c.hasta('dialogo'); c.j.historiaEspera = null; return m.opciones ?? m.textos.join(' '); };

test('los barcos: nada sin el pase de BILL, tres islas con él, todas con el RUBÍ y las lejanas con su ticket', { skip: sin, timeout: 60000 }, async () => {
  const c = await llegado('Marinera', 'medalla-7'), { j } = c, q = j.historia;
  assert.match(String(await destinos(c)), /hace falta un pase/);
  q.escenas.add('k-sete');
  assert.deepEqual((await destinos(c)).slice(0, -1), ['ISLA PRIMA', 'ISLA SECUNDA', 'ISLA TERA']);
  q.escenas.add('k-celio-rubi');
  for (const p of v.h.pasos.keys()) q.hechos.add(p);
  darMedallas(j, 8);
  const siete = ['ISLA PRIMA', 'ISLA SECUNDA', 'ISLA TERA', 'ISLA QUARTA', 'ISLA INTA', 'ISLA EXTA', 'ISLA SÉTIMA'];
  assert.deepEqual((await destinos(c)).slice(0, -1), siete);
  j.mochila.set(datos.idObj('Mystic Ticket'), 1);
  j.mochila.set(datos.idObj('Aurora Ticket'), 1);
  assert.deepEqual((await destinos(c)).slice(0, -1), [...siete, 'ROCA OMBLIGO', 'ISLA ORIGEN']);
  await v.embarcar(c, 'barco-carmin', 'ISLA SÉTIMA');
  assert.equal((await c.hasta('viaje', 5000, (m) => m.mapa === '38.117')).mapa, '38.117');
  // y se regresa
  c.j.cine = null; c.j.historiaEspera = null;
  await v.embarcar(c, 'barco-setima', 'CIUDAD CARMÍN');
  await c.hasta('viaje', 5000, (m) => m.mapa === '37.62');
  await v.cerrar(c);
});

test('la historia de las islas, entera: el METEORITO, el RUBÍ, el ZAFIRO y la red de CELIO', { skip: sin, timeout: 120000 }, async () => {
  const c = await llegado('Celia'), { j } = c;
  for (const id of ['k-sete', 'k-pedrita-papa', 'k-moteros-rine', 'k-moteros', 'k-pedrita', 'k-muestra', 'k-bill-vuelve', 'k-celio-gema', 'k-rubi', 'k-celio-rubi', 'k-zafiro', 'k-zafiro-vuelve', 'k-celio-zafiro']) {
    const e = id === 'k-sete' ? 'k-sete-bill' : id;
    try { await v.provocar(c, `e:${e}`); } catch (err) { err.message = `${id}: ${err.message}`; throw err; }
    assert.ok(v.h.hecho(j, `e:${id}`), id);
    j.historiaEspera = null; j.escena = null; c.cola.length = 0;
  }
  assert.ok(!j.mochila.get(datos.idObj('Ruby')) && !j.mochila.get(datos.idObj('Sapphire')), 'las dos piedras se quedan con CELIO');
  await v.cerrar(c);
});

// De (x, y) a cada casilla: cuántos pasos (Map k -> pasos)
function pasosDesde(m, x, y, tapa) {
  const r = new Map([[y * m.ancho + x, 0]]), cola = [[x, y, celda(m, x, y) & 15]];
  for (const [a, b, elev] of cola) for (const [dir, dx, dy] of PASOS) {
    const p = pasoPosible(m, a, b, a + dx, b + dy, dir, { elev });
    if (!p || tapa(p.x, p.y) || r.has(p.y * m.ancho + p.x)) continue;
    r.set(p.y * m.ancho + p.x, r.get(b * m.ancho + a) + 1);
    cola.push([p.x, p.y, p.elev]);
  }
  return r;
}

test('ISLA ORIGEN: el triángulo se puede seguir con los pasos que da la ROM, y despierta a DEOXYS', { skip: sin, timeout: 60000 }, async () => {
  const m = mapa('37.53'), { sitios, pasos } = m.acertijo;
  assert.equal(pasos.length, sitios.length - 1);
  const junto = ([x, y]) => PASOS.map(([dir, dx, dy]) => [x - dx, y - dy, dir]).filter(([a, b]) => celda(m, a, b) !== null && puedePisar(m, a, b, 0));
  // de dónde se puede haber tocado cada vez, y desde cuál se vino
  let donde = junto(sitios[0]).map((q) => [q]);
  for (const [n, max] of pasos.entries()) {
    const nuevo = new Map(), [tx, ty] = sitios[n + 1];
    for (const ruta of donde) {
      const [x, y] = ruta.at(-1);
      if (x === tx && y === ty) continue; // (el triángulo no te cae encima)
      const d = pasosDesde(m, x, y, (a, b) => a === tx && b === ty);
      for (const q of junto(sitios[n + 1])) if ((d.get(q[1] * m.ancho + q[0]) ?? 99) <= max && !nuevo.has(`${q[0]},${q[1]}`)) nuevo.set(`${q[0]},${q[1]}`, [...ruta, q]);
    }
    donde = [...nuevo.values()];
    assert.ok(donde.length, `no se llega a tiempo al lugar ${n + 1}`);
  }
  const c = await llegado('Triana'), { j } = c, { s } = v, i = s.juego.mapas.get('37.53').npcs.findIndex((n) => n?.mudo), e = () => j.vista.est, tocar = () => s.juego.acertijos.hablar(j, i);
  v.h.puedeEntrar = () => true;
  assert.ok(s.juego.teletransportar(j, '37.53', 15, 20, 2));
  assert.equal(v.h.visible(j, 'legendario-deoxys'), false);
  assert.equal(tocar(), true);
  assert.equal(e().n, 1);
  e().p = pasos[0] + 1; // demasiados pasos: al principio
  tocar();
  assert.equal(e().n, 0);
  for (let n = 0; n < sitios.length; n++) { e().p = n ? pasos[n - 1] : 50; assert.equal(tocar(), true, String(n)); }
  assert.ok(s.juego.acertijos.fijo(j).has(m.acertijo.hecho));
  assert.equal(j.cine?.id, 'k-deoxys');
  await v.cerrar(c);
});

test('LLAVE SETE: las siete rocas se pueden llevar a sus botones, y al hacerlo despiertan las CÁMARAS TANOBY', { skip: sin, timeout: 60000 }, async () => {
  const m = mapa('37.32'), c0 = m.acertijo, k = (x, y) => y * m.ancho + x, rocas = m.rocas.r.map(([i]) => k(m.npcs[i].x, m.npcs[i].y)), botones = c0.botones.map(([x, y]) => k(x, y));
  const libre = (q) => { const x = q % m.ancho, y = Math.floor(q / m.ancho); return celda(m, x, y) !== null && puedePisar(m, x, y, 0) && !(m.warps ?? []).some((w) => w?.x === x && w.y === y); };
  const D = [-m.ancho, m.ancho, -1, 1], w = m.warps[0], entra = [[0, -1], [0, 1], [1, 0], [-1, 0], [0, 0]].map(([dx, dy]) => k(w.x + dx, w.y + dy)).find((q) => libre(q));
  const andar = (yo, hay) => { const r = new Set([yo]), cola = [yo]; for (const q of cola) for (const d of D) if (!r.has(q + d) && libre(q + d) && !hay.has(q + d)) { r.add(q + d); cola.push(q + d); } return r; };
  // empuja una sola roca (las demás, quietas) hasta cada botón al que llegue: [dónde acaba, dónde quedas]
  const llevar = (roca, otras, yo) => {
    const hay = new Set(otras), r = new Map(), visto = new Set(), cola = [[roca, yo]];
    for (const [q, a] of cola) {
      const ando = andar(a, new Set([...hay, q])), zona = Math.min(...ando), clave = q * 1000 + zona;
      if (visto.has(clave)) continue;
      visto.add(clave);
      if (botones.includes(q) && !r.has(q)) r.set(q, a);
      for (const d of D) if (ando.has(q - d) && libre(q + d) && !hay.has(q + d)) cola.push([q + d, q]);
    }
    return r;
  };
  let intentos = 0;
  const resolver = (sueltas, puestas, yo) => {
    if (!sueltas.length) return puestas;
    if (++intentos > 4000) return null;
    for (const [n, roca] of sueltas.entries()) {
      const demas = sueltas.filter((_, i) => i !== n);
      for (const [b, a] of llevar(roca, [...demas, ...puestas], yo)) { const r = resolver(demas, [...puestas, b], a); if (r) return r; }
    }
    return null;
  };
  assert.equal(resolver(rocas, [], entra)?.length, 7, 'no tiene solución');

  const c = await llegado('Tanoba'), { j } = c, { juego } = v.s, base = juego.mapas.get('37.32');
  v.h.puedeEntrar = () => true;
  juego.teletransportar(j, '37.24', 11, 14, 2);
  assert.equal(j.vista.mapa.encuentros, null, 'dormidas');
  juego.teletransportar(j, '37.32', w.x, w.y, 2);
  const q = juego.acertijos.datos(j), pon = (n) => { const [i] = base.rocas.r[n], [x, y] = c0.botones[n], e = j.vista.est, en = e.m.findIndex((a, z) => z % 3 === 0 && a === i); if (en >= 0) e.m.splice(en, 3); e.m.push(i, x, y); return q.tipo.roca(juego.acertijos.datos(j), { x, y }); };
  for (let n = 0; n < 6; n++) assert.equal(pon(n), 'interruptor', String(n));
  c.cola.length = 0;
  assert.equal(pon(6), 'terremoto');
  assert.match((await c.hasta('dialogo')).textos.join(' '), /estruendo/);
  juego.teletransportar(j, '37.24', 11, 14, 2);
  assert.ok(j.vista.mapa.encuentros, 'ya salen los UNOWN');
  await v.cerrar(c);
});

test('CUEVA PUNTEADA: la puerta se abre con CORTE, y siguiendo los puntos se cae hasta el ZAFIRO', { skip: sin }, () => {
  const lee = { ARRIBA: 2, IZQUIERDA: 3, DERECHA: 4, ABAJO: 1 };
  assert.deepEqual([mapa('37.114').acertijo.puerta.mov, mapa('37.114').acertijo.placas[0].texto], ['Cut', 'CORTE']);
  let id = '36.115';
  for (const [n, sigue] of ['36.116', '36.117', '36.118', '36.119', '36.120'].entries()) {
    const m = mapa(id), w = m.warps.find((q) => q?.a === sigue && q.tipo === 'pisar');
    assert.ok(w && celda(m, w.x, w.y) >> 4 === 0, `${id}: por ahí se cae`);
    if (n) {
      const dir = lee[m.acertijo.placas[0].texto], [cx, cy] = m.acertijo.placas[0].en[0], [dx, dy] = DIRECCIONES[dir] ?? [];
      assert.ok(dir && Math.sign(w.x - cx) === dx && Math.sign(w.y - cy) === dy, `${id}: dice ${m.acertijo.placas[0].texto} y se cae por ${w.x},${w.y}`);
      for (const o of m.warps) if (o?.tipo === 'pisar' && o !== w) assert.equal(o.a, '36.115', 'los demás, al principio');
    }
    id = sigue;
  }
});

test('ALMACÉN ROCKET: con una contraseña no abre, con las dos sí', { skip: sin, timeout: 60000 }, async () => {
  const c = await llegado('Clavera'), { j } = c, { juego } = v.s, [x, y] = juego.mapas.get('37.109').acertijo.mira[0], leer = async () => { c.cola.length = 0; juego.acertijos.buscar(j, x, y); return (await c.hasta('dialogo')).textos.join(' '); };
  v.h.puedeEntrar = () => true;
  const abierta = () => salidaHacia(j.vista.mapa, x, y + 1, j.elev, 2)?.tipo === 'puerta';
  juego.teletransportar(j, '37.109', x, y + 1, 2);
  assert.equal(abierta(), false);
  assert.match(await leer(), /una contraseña/);
  assert.equal(abierta(), false);
  j.historia.escenas.add('k-zafiro');
  assert.match(await leer(), /dos contraseñas/);
  c.enviar({ t: 'historia_seguir' });
  await c.hasta('acertijo');
  assert.equal(abierta(), true);
  c.enviar({ t: 'pasar', dir: 2 });
  assert.equal((await c.hasta('viaje')).mapa, '36.114');
  await v.cerrar(c);
});
