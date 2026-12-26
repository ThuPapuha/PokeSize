import test from 'node:test';
import assert from 'node:assert/strict';
import { direccionEn, pantallaCompleta, completa } from '../publico/movil.js';

test('cruceta táctil en vertical y horizontal, centro y salida del mando', () => {
  for (const [w, h] of [[122, 122], [158, 142]]) {
    const dir = (x,y) => direccionEn(x*w, y*h, w, h);
    assert.equal(dir(.5,.12), 'Up');
    assert.equal(dir(.58,.85), 'Down');
    assert.equal(dir(.15,.42), 'Left');
    assert.equal(dir(.85,.47), 'Right');
    assert.equal(dir(.55,.5), '');
    assert.equal(dir(1.4,.5), '');
  }
});

for (const webkit of [false, true]) {
  test('entrar y salir de pantalla completa con ' + (webkit ? 'WebKit' : 'API estándar'), async t => {
    const texto = {}, atributos = {}, boton = {
      setAttribute(k,v) { atributos[k] = v; }, querySelector() { return texto; },
    };
    const html = {}, doc = {
      documentElement: html, getElementById: id => id === 'ampliar' ? boton : {},
    };
    const elemento = webkit ? 'webkitFullscreenElement' : 'fullscreenElement';
    html[webkit ? 'webkitRequestFullscreen' : 'requestFullscreen'] = function () { doc[elemento] = this; };
    doc[webkit ? 'webkitExitFullscreen' : 'exitFullscreen'] = function () { this[elemento] = null; };
    globalThis.document = doc;
    t.after(() => { delete globalThis.document; });
    await pantallaCompleta();
    assert.equal(completa(), true);
    assert.equal(texto.textContent, 'Salir');
    assert.equal(atributos['aria-pressed'], 'true');
    await pantallaCompleta();
    assert.equal(completa(), false);
    assert.equal(texto.textContent, 'Pantalla');
    assert.equal(atributos['aria-pressed'], 'false');
  });
}
