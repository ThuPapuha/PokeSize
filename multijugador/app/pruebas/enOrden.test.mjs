import test from 'node:test';
import assert from 'node:assert/strict';
import { enOrden } from '../publico/enOrden.js';

const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));

test('lo que llega mientras se carga el mapa de la bienvenida espera su turno (SURF y BICI no se pierden)', async () => {
  const estado = { mo: null, visto: [] };
  const recibir = async (m) => {
    if (m.t === 'bienvenida') { await espera(20); estado.mo = {}; } // (el mapa tarda; al terminar, todo de cero)
    if (m.t === 'mo') estado.mo = m.puede;
    estado.visto.push(m.t);
  };
  const llega = enOrden(recibir);
  llega({ t: 'bienvenida' }); llega({ t: 'mo', puede: { surf: true, bici: true } }); llega({ t: 'cinematica' });
  await espera(50);
  assert.deepEqual(estado, { mo: { surf: true, bici: true }, visto: ['bienvenida', 'mo', 'cinematica'] });
  llega({ t: 'paso' });
  assert.equal(estado.visto.at(-1), 'paso', 'después, cada uno al llegar');
});

test('si la bienvenida falla no se queda nadie esperando, y si la conexión ya es otra no se atiende lo viejo', async () => {
  const visto = [];
  const llega = enOrden(async (m) => { if (m.t === 'bienvenida') { await espera(5); throw new Error('sin mapa'); } visto.push(m.t); });
  const falla = llega({ t: 'bienvenida' }).catch((e) => e.message);
  llega({ t: 'aviso' });
  assert.equal(await falla, 'sin mapa');
  assert.deepEqual(visto, ['aviso']);
  const otra = enOrden(async (m) => { if (m.t === 'bienvenida') await espera(5); else visto.push('vieja'); }, () => false);
  const fin = otra({ t: 'bienvenida' }); otra({ t: 'mo' }); await fin;
  assert.deepEqual(visto, ['aviso']);
});
