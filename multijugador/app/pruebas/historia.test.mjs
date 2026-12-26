// Pruebas de la historia de Mayab (historia/mayab.json y mayab.md): que todo lo que se menciona exista,
// que cada gimnasio use su tipo, que los niveles suban y, con los datos de tu ROM, que cada Pokémon y
// objeto exista de verdad en Quetzal.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cargarDatos } from '../servidor/combate/datos.mjs';
import { TIPOS } from '../publico/reglas.js';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const H = JSON.parse(fs.readFileSync(path.join(AQUI, '..', 'historia', 'mayab.json'), 'utf8'));
const MD = fs.readFileSync(path.join(AQUI, '..', 'historia', 'mayab.md'), 'utf8');
const datos = cargarDatos(path.join(AQUI, '..', 'datos', 'combate'));
const sin = datos ? false : 'faltan datos/combate (corre el extractor con tu ROM)';

const lugares = new Map(H.lugares.map((l) => [l.id, l]));
const personajes = new Map(H.personajes.map((p) => [p.id, p]));
const todosLosEquipos = () => [
  ...H.gimnasios.map((g) => ({ quien: `gimnasio ${g.n}`, tipo: g.tipo, equipo: g.equipo })),
  ...H.liga.altoMando.map((a) => ({ quien: a.id, tipo: a.tipo, equipo: a.equipo })),
  { quien: 'campeón', equipo: H.liga.campeon.equipo },
  ...H.combatesClave.map((c) => ({ quien: c.id, equipo: c.equipo })),
];
const as = (equipo) => equipo.find((x) => x.as) ?? equipo.at(-1);
const niveles = (equipo) => equipo.map((x) => x.nivel);

test('historia: ids únicos y todo lo mencionado existe', () => {
  assert.equal(lugares.size, H.lugares.length, 'lugares repetidos');
  assert.equal(personajes.size, H.personajes.length, 'personajes repetidos');
  const lugar = (id, donde) => assert.ok(lugares.has(id), `${donde}: no existe el lugar ${id}`);
  const quien = (id, donde) => assert.ok(personajes.has(id), `${donde}: no existe el personaje ${id}`);
  for (const c of H.capitulos) {
    c.lugares.forEach((l) => lugar(l, `capítulo ${c.n}`));
    c.personajes.forEach((p) => quien(p, `capítulo ${c.n}`));
  }
  for (const g of H.gimnasios) { lugar(g.lugar, `gimnasio ${g.n}`); quien(g.lider, `gimnasio ${g.n}`); }
  H.liga.altoMando.forEach((a) => quien(a.id, 'liga'));
  quien(H.liga.campeon.id, 'liga');
  lugar(H.liga.lugar, 'liga');
  for (const c of H.combatesClave) {
    if (c.contra !== 'Rayquaza') quien(c.contra, c.id);
    if (c.contra2) quien(c.contra2, c.id);
    if (c.aliado) quien(c.aliado, c.id);
    assert.ok(H.capitulos.some((x) => x.n === c.capitulo), `${c.id}: capítulo ${c.capitulo}`);
  }
  H.xtabay.admins.forEach((a) => quien(a, 'xtabay'));
  quien(H.xtabay.jefe, 'xtabay');
  H.xtabay.bases.forEach((b) => lugar(b, 'xtabay'));
  H.postjuego.forEach((p) => lugar(p.lugar, p.id));
  H.eventosMMO.forEach((e) => lugar(e.lugar, e.id));
  Object.keys(H.zonasSalvajes).forEach((l) => lugar(l, 'zonas salvajes'));
  H.mmo.lugaresSociales.forEach((l) => lugar(l, 'mmo'));
  // los cooperativos y eventos que nombran los capítulos existen
  const coop = new Set(H.mmo.coop.map((c) => c.id)), eventos = new Set(H.eventosMMO.map((e) => e.id));
  for (const c of H.capitulos) {
    if (c.coop) assert.ok(coop.has(c.coop), `capítulo ${c.n}: cooperativo ${c.coop}`);
    if (c.evento) assert.ok(eventos.has(c.evento), `capítulo ${c.n}: evento ${c.evento}`);
  }
});

test('historia: los placeholders usados están declarados (json y guion)', () => {
  const declarados = new Set(H.personajes.flatMap((p) => [p.placeholder, p.alias].filter((x) => x?.startsWith('['))));
  for (const [fuente, texto] of [['mayab.json', JSON.stringify(H)], ['mayab.md', MD]]) {
    const usados = new Set(texto.match(/\[[A-ZÁÉÍÓÚÑ_/0-9]+\]/g) || []);
    for (const u of usados) assert.ok(declarados.has(u), `${fuente}: ${u} no está en personajes`);
  }
  // cada personaje importante sale en el guion
  for (const p of H.personajes) assert.ok(MD.includes(p.placeholder), `${p.placeholder} no sale en el guion`);
});

test('historia: capítulos en orden, de 0 medallas a 8, y cada gimnasio en su capítulo', () => {
  H.capitulos.forEach((c, i) => assert.equal(c.n, i, 'capítulos seguidos desde el prólogo'));
  for (let i = 1; i < H.capitulos.length; i++) assert.ok(H.capitulos[i].medallas >= H.capitulos[i - 1].medallas, `medallas del capítulo ${i}`);
  assert.equal(H.capitulos.at(-1).medallas, 8);
  for (const g of H.gimnasios) {
    const c = H.capitulos.filter((x) => x.gimnasio === g.n);
    assert.equal(c.length, 1, `el gimnasio ${g.n} está en un capítulo`);
    assert.equal(c[0].medallas, g.n - 1, `para el gimnasio ${g.n} llevas ${g.n - 1} medallas`);
    assert.ok(c[0].lugares.includes(g.lugar), `el capítulo del gimnasio ${g.n} pasa por ${g.lugar}`);
    assert.equal(lugares.get(g.lugar).gimnasio, g.n, `${g.lugar} dice que tiene el gimnasio ${g.n}`);
  }
  // cada capítulo sale en el guion con su título
  for (const c of H.capitulos.slice(1, -1)) assert.ok(MD.includes(c.titulo), `el guion no tiene el capítulo «${c.titulo}»`);
});

test('historia: ocho gimnasios con tipos y medallas distintos, niveles que suben y las cuatro mecánicas', () => {
  assert.deepEqual(H.gimnasios.map((g) => g.n), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.equal(new Set(H.gimnasios.map((g) => g.tipo)).size, 8);
  assert.equal(new Set(H.gimnasios.map((g) => g.medalla)).size, 8);
  for (const g of H.gimnasios) assert.ok(TIPOS.includes(g.tipo), `tipo ${g.tipo}`);
  for (let i = 1; i < 8; i++) {
    const a = H.gimnasios[i - 1], b = H.gimnasios[i];
    assert.ok(as(b.equipo).nivel > as(a.equipo).nivel, `el as del gimnasio ${b.n} es más fuerte`);
    assert.ok(Math.min(...niveles(b.equipo)) > Math.min(...niveles(a.equipo)), `gimnasio ${b.n} empieza más alto`);
    assert.ok(b.obedecen > a.obedecen, `obediencia del gimnasio ${b.n}`);
  }
  assert.deepEqual(H.gimnasios.map((g) => g.truco).filter(Boolean).sort(), ['dinamax', 'mega', 'tera', 'z']);
  // la Liga va por encima del octavo gimnasio, el campeón por encima del Alto Mando
  const ocho = as(H.gimnasios[7].equipo).nivel;
  const am = H.liga.altoMando.map((a) => as(a.equipo).nivel);
  assert.ok(Math.min(...H.liga.altoMando.flatMap((a) => niveles(a.equipo))) > ocho);
  assert.ok(as(H.liga.campeon.equipo).nivel > Math.max(...am));
  assert.equal(new Set(H.liga.altoMando.map((a) => a.tipo)).size, 4);
  // el nivel máximo de la historia es el del jefe final
  const max = Math.max(...todosLosEquipos().flatMap((e) => niveles(e.equipo)));
  assert.equal(H.region.nivelMaximoHistoria, max);
  for (const e of todosLosEquipos()) {
    assert.ok(e.equipo.length >= 1 && e.equipo.length <= 6, `${e.quien}: de 1 a 6 Pokémon`);
    for (const x of e.equipo) assert.ok(Number.isInteger(x.nivel) && x.nivel >= 1 && x.nivel <= 100, `${e.quien}: nivel ${x.nivel}`);
  }
});

test('historia: el inicial del rival le gana al tuyo', () => {
  const tipo = Object.fromEntries(H.iniciales.map((i) => [i.especie, i.tipo]));
  const gana = { Fuego: 'Planta', Agua: 'Fuego', Planta: 'Agua' };
  for (const [tuyo, suyo] of Object.entries(H.inicialRival)) assert.equal(gana[tipo[suyo]], tipo[tuyo], `${suyo} contra ${tuyo}`);
  assert.equal(Object.keys(H.inicialRival).length, H.iniciales.length);
});

test('historia: cada Pokémon y objeto existe en tu ROM y cada gimnasio usa su tipo', { skip: sin }, () => {
  const especie = (n) => datos.especies.findIndex((e) => e?.n === n && e.sel);
  const usadas = new Set();
  for (const e of todosLosEquipos()) {
    for (const x of e.equipo) {
      if (x.especie === 'INICIAL_RIVAL') continue;
      const i = especie(x.especie);
      assert.ok(i > 0, `${e.quien}: ${x.especie} no está en la ROM`);
      usadas.add(x.especie);
      if (e.tipo) {
        const t = TIPOS.indexOf(e.tipo);
        assert.ok(datos.especies[i].t.includes(t), `${e.quien}: ${x.especie} no es de tipo ${e.tipo}`);
      }
      if (x.objeto) {
        const o = datos.objetos.findIndex((y) => y?.n === x.objeto);
        assert.ok(o > 0, `${e.quien}: el objeto ${x.objeto} no está en la ROM`);
      }
    }
  }
  const sueltas = [
    ...H.iniciales.map((i) => i.especie), ...H.xtabay.reclutas, ...Object.values(H.zonasSalvajes).flat(),
    ...H.postjuego.flatMap((p) => [p.encuentro?.especie, ...(p.encuentros || [])]).filter(Boolean),
  ];
  for (const n of sueltas) assert.ok(especie(n) > 0, `${n} no está en la ROM`);
  for (const i of H.iniciales) assert.ok(datos.especies[especie(i.especie)].t.includes(TIPOS.indexOf(i.tipo)), `${i.especie} es ${i.tipo}`);
  assert.ok(especie(H.region.legendario) > 0);
  // las megapiedras son de su Pokémon
  for (const e of todosLosEquipos()) {
    for (const x of e.equipo) if (x.objeto?.endsWith('ita')) assert.ok(x.objeto.startsWith(x.especie), `${x.objeto} no es de ${x.especie}`);
  }
});

test('mapa de la región: solo dibujo (sin scripts, estilos en línea ni enlaces)', () => {
  const svg = fs.readFileSync(path.join(AQUI, '..', 'publico', 'region', 'mayab.svg'), 'utf8');
  assert.ok(svg.startsWith('<svg'));
  assert.equal(svg.match(/<script|<style|\sstyle=|\son[a-z]+=|href=|<foreignObject/i), null);
  for (const g of H.gimnasios.slice(3)) assert.ok(svg.includes(lugares.get(g.lugar).nombre.replace('Puerto ', '')), `${g.lugar} en el mapa`);
});
