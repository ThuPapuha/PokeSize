// Trabajador de audio: baja una canción ya extraída (eventos + instrumentos) y la sintetiza con
// mp2k.js fuera del hilo principal, para que el juego no se trabe mientras tanto.
import { renderizar } from './mp2k.js';

const HZ = 26758; // el doble de la frecuencia de mezcla de Esmeralda: suena igual y pesa poco
let banco = null;

function cargarBanco() {
  banco ??= fetch('/datos/audio/muestras.bin').then(async (r) => {
    if (!r.ok) throw new Error('faltan las muestras de audio (¿corriste el extractor?)');
    return new Int8Array(await r.arrayBuffer());
  });
  banco.catch(() => { banco = null; }); // si falló, se reintenta la próxima vez
  return banco;
}

async function cargarCancion(id) {
  const r = await fetch(`/datos/audio/canciones/${id}.json`);
  if (!r.ok) throw new Error(`no está la canción ${id}`);
  const c = await r.json();
  if (!c || !Array.isArray(c.pistas) || typeof c.instrumentos !== 'object') throw new Error(`canción ${id} dañada`);
  return c;
}

self.onmessage = async ({ data }) => {
  const pedido = data?.pedido, id = data?.id;
  if (!Number.isInteger(pedido) || !Number.isInteger(id) || id < 0 || id > 4095) return;
  try {
    const [muestras, cancion] = await Promise.all([cargarBanco(), cargarCancion(id)]);
    const r = renderizar(cancion, muestras, HZ);
    self.postMessage({ pedido, hz: HZ, L: r.L, R: r.R, inicioBucle: r.inicioBucle, finBucle: r.finBucle }, [r.L.buffer, r.R.buffer]);
  } catch (e) {
    self.postMessage({ pedido, error: String(e?.message || e) });
  }
};
