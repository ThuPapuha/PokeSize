// Solo lectura. Ejecutar con la edición española Alpha 9 v1 y los datos locales del proyecto.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Rom, leerTexto } from './rom.mjs';
import { buscarGrupos, leerMapa } from './mapas.mjs';
import { recorrer } from './guiones.mjs';
import { MEGAS } from './dificultad.mjs';
import { cargarDatos } from '../servidor/combate/datos.mjs';

if (!process.argv[2]?.toLowerCase().endsWith('.gba')) throw Error('Indica la ruta a la ROM .gba.');
const rom = new Rom(fs.readFileSync(process.argv[2]));
const leer = f => JSON.parse(fs.readFileSync(new URL('../' + f + '.json', import.meta.url)));
const datos = cargarDatos(fileURLToPath(new URL('../datos/combate', import.meta.url)));
const indice = leer('datos/indice');
const grupos = buscarGrupos(rom);
assert.equal(rom.n, 0x2000000);
assert.deepEqual([...rom.b.subarray(0x2d0ced, 0x2d0cf1)], [0x33, 0x9a, 1, 1]); // playbgm 410
assert.ok(indice.audio.canciones.includes(410));
const ruta = leerMapa(rom, grupos, 0, 16).eventos;
for (const [n, g] of [[1,64],[2,97],[3,98]]) assert.equal(rom.u16(rom.off(rom.u32(ruta+4)) + n*24 + 2), g);

for (const region of ['kanto', 'johto']) {
  const p = leer('proyectos/' + region), h = leer('historia/' + region);
  const filas = new Set();
  const tabla = k => region === 'kanto' ? 0x19a4b30 + (k - 8606)*32 : 0x199813c + (k - 4345)*32;
  const nombre = k => leerTexto(rom, tabla(k)+15, 11);
  assert.equal(nombre(region === 'kanto' ? 8606 : 4115), region === 'kanto' ? 'BROCK' : 'FALKNER');
  function comprobar(k, equipo) {
    const o = tabla(k), formato = rom.u8(o+26) >> 1, ancho = [8,16,8,16,28][formato];
    assert.ok(ancho && equipo.length >= 1 && equipo.length <= 6, String(k));
    assert.equal(equipo.length, rom.u8(o+27), nombre(k));
    for (const [j,s] of equipo.entries()) {
      const q = rom.off(rom.u32(o)) + j*ancho + (formato === 4 ? 8 : 2);
      const especie = rom.u16(q+2), ref = datos.especie(especie);
      assert.equal(s.nivel, rom.u16(q), nombre(k));
      if (s.especie === 'INICIAL_RIVAL') assert.equal(j, equipo.length-1);
      else if (typeof s.especie === 'string') assert.equal(s.especie, ref.n, nombre(k));
      else if (ref.sel) assert.equal(s.especie, especie, nombre(k));
      else assert.equal(datos.especie(s.especie).n, ref.n);
    }
    filas.add(k);
  }
  let enlaces = 0;
  for (const t of p.entrenadores) {
    if (!t.entrenadorRom) continue;
    const mega = MEGAS[region]?.[t.clave]; // lo que se le añadió para su Mega no está en la ROM (el Barbaracle de BROCK)
    comprobar(t.entrenadorRom, mega?.suma ? t.equipo.filter(s => datos.especie(s.especie)?.n !== mega.de) : t.equipo);
    const o = leerMapa(rom, grupos, ...t.mapa.split('.').map(Number)).eventos;
    const objetos = Array.from({length: rom.u8(o)}, (_,n) => rom.off(rom.u32(o+4)) + n*24);
    const candidatos = objetos.filter(e => rom.u16(e+2) === indice.npcs[t.s].g);
    assert.ok(candidatos.length, t.nombre);
    if (candidatos.some(e => recorrer(rom, rom.u32(e+16)).idEntrenador === t.entrenadorRom)) enlaces++;
    else assert.equal(t.entrenadorRom, 8630); // Azul tiene varias ramas
  }
  for (const e of Object.values(h.equipos)) {
    comprobar(e.entrenadorRom, e.equipo);
    if (e.variantes?.AZUL) for (const [j, sp] of ['Squirtle','Bulbasaur','Charmander'].entries()) {
      comprobar(e.entrenadorRom+j, e.variantes.AZUL[sp].equipo);
    }
  }
  for (const v of Object.values(h.variantesLiga?.['auto-liga-5'] ?? {})) comprobar(v.entrenadorRom, v.sets);
  console.log(region, filas.size, 'fichas de equipos,', enlaces, 'eventos con gráfico y entrenador coincidentes.');
}
