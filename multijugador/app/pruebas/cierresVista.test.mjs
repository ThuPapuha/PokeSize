import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Fuente } from '../publico/texto.js';
import { pantallasDe } from '../publico/dialogo.js';
import { dibujarCierres } from '../publico/cierres.js';
import { limpiarTexto } from '../publico/reglas.js';

const ruta = archivo => new URL('../' + archivo, import.meta.url);
const leer = archivo => JSON.parse(fs.readFileSync(ruta(archivo)));
const interfaz = 'datos/combate/interfaz/interfaz.json';
const nuevas = p => p.ya ? p.lineas.slice(1) : p.lineas;

test('el nombre se sustituye antes de ajustar incluso palabras sin espacios', () => {
  const paginas = pantallasDe(['{JUGADOR}\fFin'], { jugador: 'ABCDEFGHIJK', ancho: 24 });
  assert.deepEqual(paginas.flatMap(nuevas), ['ABCD', 'EFGH', 'IJK', 'Fin']);
});

test('los avisos de las tres regiones caben completos en el cuadro', { skip: !fs.existsSync(ruta(interfaz)) }, () => {
  const info = leer(interfaz), fuente = new Fuente();
  fuente.anchos = info.anchos;
  fuente.letras = new Map(Object.entries(info.letras));
  const medir = linea => fuente.ancho(linea);
  for (const region of ['hoenn', 'johto', 'kanto']) {
    for (const { aviso } of Object.values(leer('historia/' + region + '.json').cerrados)) {
      if (!aviso) continue;
      const paginas = pantallasDe([aviso], { ancho: 208, medir });
      assert.ok(paginas.every(p => p.lineas.length <= 2 && p.lineas.every(l => medir(l) <= 208)), aviso);
      assert.equal(paginas.flatMap(nuevas).join(' '), limpiarTexto(aviso, 300));
    }
  }
});

test('cada acceso se tapa solo con el cierre de ese mapa y jugador', { skip: !fs.existsSync(ruta('datos/mapas/0.35.json')) }, () => {
  let trazos = 0;
  const g = { drawImage() { trazos++; }, fillRect() { trazos++; } };
  const accesos = [
    ['0.35', 7, 55], ['0.20', 9, 20], ['0.26', 29, 87], ['24.0', 4, 2],
    ['0.46', 36, 6], ['0.5', 70, 5], ['0.7', 31, 16], ['0.31', 47, 8],
    ['0.8', 18, 41], ['34.104', 8, 4], ['34.88', 12, 10], ['0.14', 8, 1],
    ['38.49', 15, 2], ['24.13', 16, 18], ['0.31', 65, 10], ['0.8', 18, 27],
  ];
  for (const [id, x, y] of accesos) {
    const mapa = leer('datos/mapas/' + id + '.json');
    const i = mapa.warps.findIndex(w => w.x === x && w.y === y);
    assert.ok(i >= 0, id);
    const warps = new Map([[String(i), 'Cerrado']]);
    const pintar = m => dibujarCierres(g, { mapa }, { mapa: m, warps }, null, 0, 0);
    trazos = 0;
    pintar('otro');
    assert.equal(trazos, 0);
    pintar(id);
    assert.ok(trazos > 0, id);
    trazos = 0;
    warps.clear();
    pintar(id);
    assert.equal(trazos, 0);
  }
});

test('el portón de Caoba se abre al desaparecer el actor del bloqueo', () => {
  const mapa = { id: '35.22', npcs: [{ actor: 'puerta-15' }] };
  const historia = { activa: true, ocultos: new Set() };
  let trazos = 0;
  const pintar = () => dibujarCierres({ fillRect() { trazos++; } }, { mapa }, null, historia, 0, 0);
  pintar();
  assert.ok(trazos > 0);
  trazos = 0;
  historia.ocultos.add('puerta-15');
  pintar();
  assert.equal(trazos, 0);
});
