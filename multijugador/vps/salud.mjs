import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as esperar } from 'node:timers/promises';

const [modo, directorio = 'multijugador/app'] = process.argv.slice(2);
const host = '127.0.0.1';
const regiones = ['hoenn', 'kanto', 'johto'];
async function comprobar(puerto) {
  const base = 'http://' + host + ':' + puerto;
  const get = (ruta) => fetch(base + ruta, { signal: AbortSignal.timeout(4000) });
  const estado = await (await get('/info')).json();
  assert(estado.combate && estado.cuentas && estado.historia);
  assert.deepEqual(estado.regiones, regiones);
  for (const id of ['papu', 'des', 'papuha']) assert(estado.personajes.includes(id), 'Falta ' + id);
  for (const ruta of ['/', '/datos/indice.json', '/datos/personajes.png', '/datos/anim/rom.bin', '/datos/combate/interfaz/espaldas.png']) {
    const res = await fetch(base + ruta, { method: 'HEAD', signal: AbortSignal.timeout(4000) });
    assert(res.ok && Number(res.headers.get('content-length')) > 0, ruta);
  }
  assert.equal((await get('/cuentas/regiones.json')).status, 404);
  return estado;
}

async function listo(puerto, hijo) {
  for (let n = 0; n < 60; n++) {
    if (hijo && hijo.exitCode !== null) throw Error('El servidor de prueba se cerró');
    try { return await comprobar(puerto); }
    catch (e) {
      if (n === 59 || e.code === 'ERR_ASSERTION') throw e;
      await esperar(500);
    }
  }
}

async function ensayar() {
  const cwd = resolve(directorio);
  const temporal = mkdtempSync(join(tmpdir(), 'quetzal-ensayo-'));
  const puerto = 17395;
  const args = ['servidor/servidor.mjs', '--host', host, '--puerto', String(puerto),
    '--cuentas', join(temporal, 'regiones.json'), ...regiones.flatMap((r) => ['--proyecto', 'proyectos/' + r + '.json'])];
  const hijo = spawn(process.execPath, args, { cwd, env: { ...process.env, QUETZAL_VPS: '1' }, stdio: ['ignore', 'pipe', 'inherit'] });
  const fin = once(hijo, 'exit');
  try {
    // Esperar al proceso que acabamos de iniciar, incluso si otro servicio ya ocupaba el puerto.
    let texto = '';
    hijo.stdout.on('data', (buf) => { texto += buf; });
    for (let n = 0; n < 150 && hijo.exitCode === null && !texto.includes('http://localhost:' + puerto); n++) await esperar(200);
    assert(texto.includes('http://localhost:' + puerto), 'No arrancó el servidor de ensayo');
    const info = await listo(puerto, hijo);
    const indice = JSON.parse(readFileSync(join(cwd, 'datos/indice.json')));
    assert.equal(info.personajes.length, indice.personajes.length);
    const ws = new WebSocket('ws://' + host + ':' + puerto + '/ws');
    try {
      await new Promise((ok, mal) => {
        const t = setTimeout(() => { ws.close(); mal(Error('Sin respuesta WebSocket')); }, 6000);
        ws.onopen = () => ws.send(JSON.stringify({ t: 'hola', v: info.protocolo, nombre: 'Ensayo', apariencia: { base: 'papuha' } }));
        ws.onerror = () => { clearTimeout(t); mal(Error('Falló WebSocket')); };
        ws.onmessage = ({data}) => {
          const m = JSON.parse(data);
          if (m.t === 'elige_region') ws.send(JSON.stringify({ t: 'region', region: 'hoenn' }));
          if (m.t === 'error') { clearTimeout(t); mal(Error(m.codigo)); }
          if (m.t === 'bienvenida') {
            clearTimeout(t);
            if (m.apariencia?.base !== 'papuha') mal(Error('Apariencia incorrecta'));
            else ok();
          }
        };
      });
    } finally { ws.close(); }
    console.log('Ensayo correcto con HTTP, WebSocket, tres regiones y', info.personajes.length, 'personajes.');
  } finally {
    if (hijo.exitCode === null) hijo.kill('SIGTERM');
    await fin;
    rmSync(temporal, { recursive: true, force: true });
  }
}

if (modo === 'ensayo') await ensayar();
else if (modo === 'activo') await listo(7395);
else if (modo === 'libre') {
  for (let intento = 0; ; intento++) {
    const res = await fetch('http://' + host + ':7395/info', { signal: AbortSignal.timeout(4000) });
    const info = await res.json();
    if (info.jugadores === 0) break;
    if (intento === 30) throw Error('Hay jugadores conectados. Reintenta cuando terminen.');
    await esperar(10000);
  }
} else throw Error('Usa ensayo, activo o libre');
