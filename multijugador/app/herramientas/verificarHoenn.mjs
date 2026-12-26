// Auditoría local de la edición española Alpha 9 v1. Solo lectura, sin invocar el extractor ni el servidor.
// node herramientas/verificarHoenn.mjs ruta/al/archivo.gba
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Rom, leerTexto } from './rom.mjs';
import { leerMensaje, recorrer } from './guiones.mjs';
import { buscarGrupos, leerMapa } from './mapas.mjs';
import { cargarDatos } from '../servidor/combate/datos.mjs';
import { fileURLToPath } from 'node:url';

const archivo = process.argv[2];
if (!archivo?.toLowerCase().endsWith('.gba')) throw Error('Indica el archivo .gba de Quetzal español Alpha 9 v1.');
const rom = new Rom(fs.readFileSync(archivo));
assert.equal(rom.n, 0x2000000);
const leer = (f) => JSON.parse(fs.readFileSync(new URL('../' + f + '.json', import.meta.url), 'utf8'));
const p = leer('proyectos/hoenn'), h = leer('historia/hoenn'), indice = leer('datos/indice');
const datos = cargarDatos(fileURLToPath(new URL('../datos/combate', import.meta.url)));
const grupos = buscarGrupos(rom);
const base = 0x51c240; // gTrainers de herramientas/rivales.mjs (32 bytes)
const tabla = (k) => base + k * 32;
const nombre = (k) => leerTexto(rom, tabla(k) + 15, 11);
assert.equal(nombre(265), 'PETRA');
assert.equal(nombre(335), 'PLUBIO');
const filas = new Set();
function verificar(k, equipo, foto) {
  const t = tabla(k), formato = rom.u8(t + 26) >> 1, n = rom.u8(t + 27);
  const ancho = [8,16,8,16,28][formato];
  assert.ok(ancho && n >= 1 && n <= 6, 'Formato de equipo desconocido ' + k);
  assert.equal(equipo.length, n, nombre(k));
  assert.equal(foto, rom.u8(t + 14), 'Retrato de ' + nombre(k));
  for (const [j, s] of equipo.entries()) {
    const q = rom.off(rom.u32(t)) + j * ancho + (formato === 4 ? 8 : 2);
    const especie = rom.u16(q + 2), e = datos.especie(especie);
    assert.equal(rom.u16(q), s.nivel, nombre(k));
    if (typeof s.especie === 'string') assert.equal(s.especie, e.n, nombre(k));
    else if (e.sel) assert.equal(s.especie, especie, nombre(k));
    else assert.equal(datos.especie(s.especie).n, e.n, 'Forma jugable de ' + e.n);
  }
  filas.add(k);
}
let vinculados = 0;
for (const t of p.entrenadores) {
  const k = t.entrenadorRom;
  assert.ok(t.nombre.endsWith(nombre(k)), t.nombre);
  verificar(k, t.equipo, t.foto);
  // Leer incluso los eventos ocultos por bandera. recorrer() solo resuelve una rama.
  const o = leerMapa(rom, grupos, ...t.mapa.split('.').map(Number)).eventos;
  const grafico = indice.npcs[t.s].g;
  const candidatos = [];
  for (let j = 0; j < rom.u8(o); j++) {
    const e = rom.off(rom.u32(o + 4)) + j * 24;
    if (rom.u16(e + 2) === grafico) candidatos.push(recorrer(rom, rom.u32(e + 16)).idEntrenador);
  }
  assert.ok(candidatos.length, t.nombre);
  if (candidatos.includes(k)) vinculados++;
  else assert.ok([269,335].includes(k), 'Sin evento para ' + t.nombre);
}
for (const e of Object.values(h.equipos)) {
  if (!e.variantes) verificar(e.entrenador, e.equipo, e.foto);
  else for (const [rival, variantes] of Object.entries(e.variantes)) {
    for (const v of Object.values(variantes)) {
      assert.equal(nombre(v.entrenador), rival);
      verificar(v.entrenador, v.equipo, e.fotos[rival]);
    }
  }
}
const mensaje = (o) => leerMensaje(rom, 0x8000000 + o).replace(/\s+/g, ' ').trim();
const pasos = h.capitulos.flatMap(c => c.pasos);
for (const [id, o] of [['bolsa',0x2d0ed1],['rescate',0x2d0f45],['recluta-pirico',0x31d93c],['paz',0x2cc518]]) {
  const paso = pasos.find(p => p.id === id);
  assert.ok([...paso.texto, ...(paso.gana ?? [])].includes(mensaje(o)), id);
}
for (const [n,o] of [0x2fb81b,0x2e3e3b,0x2f5cab,0x2e630a,0x2ed0f9,0x2ff15f,0x30a968,0x30e796].entries()) {
  const lider = p.entrenadores.find(t => t.clave === 'auto-gim-' + (n + 1));
  assert.ok(mensaje(o).includes(lider.medalla), lider.medalla);
}
console.log(filas.size + ' fichas con especies, niveles y retratos. ' + vinculados + ' eventos enlazados por guion. Ocho medallas y cuatro mensajes coinciden.');
