// Editor de proyectos propios: pones entrenadores de ruta y líderes de gimnasio sobre los mapas de Kanto, Johto o
// Hoenn (los que sacó el extractor de tu ROM) y se guardan en proyectos/<nombre>.json. Luego el servidor del juego
// los carga con --proyecto (ver EDITOR.md).
// En /isla se pinta la Isla Coliseo: lo pintado va a herramientas/disenos/isla-coliseo.pintado.json y "Aplicar al
// juego" corre el extractor con tu ROM (solo la lee; la ruta queda en herramientas/editor/local.json).
//
// Uso:  node herramientas/editor/servidor.mjs [--puerto 7394] [--host 127.0.0.1]
//
// Solo escucha en tu PC (127.0.0.1): es para editar, no para tus amigos. Lee datos/ y escribe en proyectos/, en lo
// pintado de las islas y en local.json; datos/ solo lo cambia el extractor cuando aplicas lo pintado.
import http from 'node:http';
import fs from 'node:fs';
import { execFile } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cargarDatos } from '../../servidor/combate/datos.mjs';
import { limpiarProyecto, NOMBRE_PROYECTO, ESTILOS_PROYECTO, VISTA_MAX } from '../../servidor/proyectos.mjs';
import { prepararMapa } from '../../publico/reglas.js';
import { ISLAS, GRUPO_ISLAS } from '../disenos/index.mjs';
import { limpiarPintado, archivoPintado, CARPETA_PINTADOS } from '../disenos/pintado.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const APP = path.resolve(AQUI, '..', '..');
const MAX_CUERPO = 2 * 1024 * 1024;
const ID_MAPA = /^\d{1,3}\.\d{1,3}$/;
const TIPOS = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.png': 'image/png',
};
const RUTA_ROM_MAX = 400;
const TAMANO_ROM = [1 << 20, 64 << 20]; // de 1 a 64 MB
// lo que se pinta: las islas con pintable (herramientas/disenos/index.mjs)
const PINTABLES = ISLAS.filter((d) => d.pintable).map((d) => ({
  clave: d.clave, id: `${GRUPO_ISLAS}.${d.n}`, nombre: d.nombre, ancho: d.ancho, alto: d.alto, guias: d.guias ?? [], llegada: d.llegada ?? null,
}));

// Rehace las islas con la ROM (en otro proceso): { ok, salida }
export function extraerIslas(rutaRom) {
  return new Promise((ok) => {
    execFile(process.execPath, [path.join(APP, 'herramientas', 'extraer.mjs'), rutaRom, '--solo-coliseo'],
      { cwd: APP, timeout: 10 * 60 * 1000, maxBuffer: 8 << 20, windowsHide: true }, (err, out, errOut) => {
        const salida = `${out ?? ''}${errOut ?? ''}`.trim().split(/\r?\n/).slice(-20).join('\n');
        ok({ ok: !err, salida: err && !salida ? err.message : salida });
      });
  });
}

const CSP = "default-src 'self'; img-src 'self'; style-src 'self'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";

// carpetas: { datos, proyectos, historia, pintados, local } y extraer (las pruebas usan otras)
export function crearEditor({ datos: DATOS = path.join(APP, 'datos'), proyectos: PROYECTOS = path.join(APP, 'proyectos'),
  historia: HISTORIA = path.join(APP, 'historia'), pintados: PINTADOS = CARPETA_PINTADOS,
  local: LOCAL = path.join(AQUI, 'local.json'), extraer = extraerIslas, log = console.log } = {}) {
  const indice = JSON.parse(fs.readFileSync(path.join(DATOS, 'indice.json'), 'utf8'));
  const combate = cargarDatos(path.join(DATOS, 'combate'));
  if (!combate) throw new Error('faltan los datos de combate (datos/combate); corre el extractor con tu ROM');
  const regiones = indice.regiones && typeof indice.regiones === 'object' ? indice.regiones : {};
  const sprites = Array.isArray(indice.npcs) ? indice.npcs : [];
  // los mapas de las regiones (no los de Mayab, que tiene su propio sistema: historia/entrenadores.json)
  const mapas = Object.entries(indice.mapas ?? {}).filter(([id, m]) => ID_MAPA.test(id) && regiones[m?.region])
    .map(([id, m]) => [id, m.nombre, m.region]);
  const deRegion = new Set(mapas.map(([id]) => id));
  let reglas = {};
  try { reglas = JSON.parse(fs.readFileSync(path.join(HISTORIA, 'entrenadores.json'), 'utf8')); } catch { /* sin nombres de clase */ }
  const info = {
    regiones, mapas, sprites, margen: indice.margen ?? 0, estilos: ESTILOS_PROYECTO, vistaMax: VISTA_MAX,
    clases: reglas.clases ?? {}, ellas: reglas.ellas ?? [],
    especies: combate.especies.map((e, i) => (e?.sel ? [i, e.n, e.num ?? i] : null)).filter(Boolean),
    movs: combate.movs.map((m, i) => (i && m?.n ? [i, m.n] : null)).filter(Boolean),
  };
  const infoTexto = JSON.stringify(info);
  const cache = new Map();
  const mapa = (id) => {
    if (!deRegion.has(id)) return null;
    if (!cache.has(id)) {
      try { cache.set(id, prepararMapa(JSON.parse(fs.readFileSync(path.join(DATOS, 'mapas', `${id}.json`), 'utf8')))); } catch { cache.set(id, null); }
    }
    return cache.get(id);
  };
  const archivoDe = (nombre) => path.join(PROYECTOS, `${nombre}.json`);
  const islaDe = (clave) => PINTABLES.find((d) => d.clave === clave) ?? null;
  const deIsla = new Set(PINTABLES.map((d) => d.id));

  // la ruta de tu ROM (solo en esta PC, para "Aplicar al juego")
  const leerLocal = () => { try { return JSON.parse(fs.readFileSync(LOCAL, 'utf8')) ?? {}; } catch { return {}; } };
  function estadoRom() {
    const { rom } = leerLocal();
    const ruta = typeof rom === 'string' ? rom : '';
    let existe = false;
    try { existe = Boolean(ruta) && fs.statSync(ruta).isFile(); } catch { /* no está */ }
    return { ruta, existe };
  }
  function ponerRom(ruta) {
    if (typeof ruta !== 'string' || !ruta.trim() || ruta.length > RUTA_ROM_MAX) return 'Escribe la ruta de tu ROM.';
    ruta = ruta.trim().replace(/^"(.*)"$/, '$1');
    if (!/\.gba$/i.test(ruta) || !path.isAbsolute(ruta)) return 'Tiene que ser la ruta completa de un archivo .gba.';
    let st;
    try { st = fs.statSync(ruta); } catch { return 'No encuentro ese archivo.'; }
    if (!st.isFile() || st.size < TAMANO_ROM[0] || st.size > TAMANO_ROM[1]) return 'Ese archivo no parece una ROM.';
    fs.writeFileSync(`${LOCAL}.tmp`, `${JSON.stringify({ ...leerLocal(), rom: ruta }, null, 1)}\n`);
    fs.renameSync(`${LOCAL}.tmp`, LOCAL);
    log(`ROM para aplicar las islas: ${ruta}`);
    return null;
  }
  function leerPintadoIsla(d) {
    try { return limpiarPintado(JSON.parse(fs.readFileSync(archivoPintado(d.clave, PINTADOS), 'utf8')), d.ancho, d.alto).pintado; } catch { return { piezas: {}, paredes: {} }; }
  }
  function guardarPintado(d, crudo) {
    const { pintado, avisos } = limpiarPintado(crudo, d.ancho, d.alto);
    const archivo = archivoPintado(d.clave, PINTADOS);
    fs.mkdirSync(PINTADOS, { recursive: true });
    fs.writeFileSync(`${archivo}.tmp`, `${JSON.stringify(pintado, null, 1)}\n`);
    fs.renameSync(`${archivo}.tmp`, archivo);
    log(`guardado ${path.basename(archivo)}: ${Object.keys(pintado.piezas).length} piezas, ${Object.keys(pintado.paredes).length} paredes`);
    return { pintado, avisos };
  }
  let aplicando = false;

  function listaProyectos() {
    let nombres = [];
    try { nombres = fs.readdirSync(PROYECTOS).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).filter((n) => NOMBRE_PROYECTO.test(n)); } catch { /* aún no hay */ }
    return nombres.sort().map((nombre) => {
      try {
        const p = JSON.parse(fs.readFileSync(archivoDe(nombre), 'utf8'));
        const ents = Array.isArray(p.entrenadores) ? p.entrenadores : [];
        return { nombre, region: p.region ?? null, entrenadores: ents.filter((e) => e?.tipo !== 'lider').length, lideres: ents.filter((e) => e?.tipo === 'lider').length };
      } catch { return { nombre, region: null, entrenadores: 0, lideres: 0, roto: true }; }
    });
  }

  function guardar(nombre, crudo) {
    const { proyecto, avisos } = limpiarProyecto({ ...crudo, nombre }, { mapa, datos: combate, sprites, estricto: false });
    fs.mkdirSync(PROYECTOS, { recursive: true });
    const archivo = archivoDe(nombre);
    fs.writeFileSync(`${archivo}.tmp`, `${JSON.stringify(proyecto, null, 1)}\n`);
    fs.renameSync(`${archivo}.tmp`, archivo);
    log(`guardado ${path.relative(APP, archivo)}: ${proyecto.entrenadores.length} entrenadores${avisos.length ? `, ${avisos.length} avisos` : ''}`);
    return { proyecto, avisos };
  }

  const servidor = http.createServer((req, res) => {
    const cab = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-cache' };
    const enviar = (estado, cuerpo, tipo = TIPOS['.json']) => {
      const datos = Buffer.isBuffer(cuerpo) ? cuerpo : Buffer.from(typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo));
      res.writeHead(estado, { ...cab, 'Content-Type': tipo, 'Content-Length': datos.length, ...(tipo === TIPOS['.html'] ? { 'Content-Security-Policy': CSP, 'X-Frame-Options': 'DENY' } : {}) });
      res.end(req.method === 'HEAD' ? undefined : datos);
    };
    const error = (estado, texto) => enviar(estado, { error: texto });
    // solo desde esta PC y desde la página del editor (que otra página no pueda guardar ni leer nada)
    const puerto = servidor.address()?.port;
    const host = String(req.headers.host ?? '');
    if (![`127.0.0.1:${puerto}`, `localhost:${puerto}`, `[::1]:${puerto}`].includes(host)) return error(403, 'Solo desde esta PC.');
    let ruta;
    try { ruta = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { return error(400, 'Ruta inválida.'); }
    if (ruta.includes('\0')) return error(400, 'Ruta inválida.');

    // un cuerpo JSON que solo puede mandar la página del editor (un formulario de otra página no puede mandar esta
    // cabecera ni JSON sin preguntar antes: CORS)
    const leerJson = (max, listo) => {
      if (req.headers['x-editor'] !== '1' || !String(req.headers['content-type'] ?? '').startsWith('application/json')) return error(403, 'Solo desde el editor.');
      const origen = req.headers.origin;
      if (origen && origen !== `http://${host}`) return error(403, 'Solo desde el editor.');
      let largo = 0;
      const partes = [];
      req.on('data', (d) => { largo += d.length; if (largo <= max) partes.push(d); });
      req.on('end', () => {
        if (largo > max) return error(413, 'Es demasiado grande.');
        let crudo;
        try { crudo = JSON.parse(Buffer.concat(partes).toString('utf8')); } catch { return error(400, 'No es JSON.'); }
        return listo(crudo);
      });
      return undefined;
    };

    if (ruta.startsWith('/api/')) {
      if (req.method === 'GET' && ruta === '/api/info') return enviar(200, infoTexto);
      // las islas que se pintan y tu ROM
      if (req.method === 'GET' && ruta === '/api/islas') {
        return enviar(200, { islas: PINTABLES.map((d) => ({ ...d, paleta: fs.existsSync(path.join(DATOS, 'mapas', `${d.id}-piezas.json`)) })), margen: indice.margen ?? 0, rom: estadoRom() });
      }
      if (ruta === '/api/rom') {
        if (req.method === 'GET') return enviar(200, estadoRom());
        if (req.method !== 'PUT') return error(405, 'Método no permitido.');
        return leerJson(4096, (crudo) => {
          const mal = ponerRom(crudo?.ruta);
          return mal ? error(400, mal) : enviar(200, estadoRom());
        });
      }
      const isla = /^\/api\/islas\/([a-z0-9-]{1,32})\/(pintado|aplicar)$/.exec(ruta);
      if (isla) {
        const d = islaDe(isla[1]);
        if (!d) return error(404, 'Esa isla no existe.');
        if (isla[2] === 'pintado') {
          if (req.method === 'GET') return enviar(200, leerPintadoIsla(d));
          if (req.method !== 'PUT') return error(405, 'Método no permitido.');
          return leerJson(MAX_CUERPO, (crudo) => {
            try { return enviar(200, guardarPintado(d, crudo)); } catch (e) { log(`no pude guardar lo pintado: ${e.message}`); return error(500, 'No pude guardar el archivo.'); }
          });
        }
        if (req.method !== 'POST') return error(405, 'Método no permitido.');
        return leerJson(1024, async () => {
          const rom = estadoRom();
          if (!rom.existe) return error(400, 'Primero di dónde está tu ROM.');
          if (aplicando) return error(409, 'Ya se está aplicando.');
          aplicando = true;
          log(`aplicando lo pintado de ${d.nombre} (extractor con tu ROM)...`);
          try {
            const r = await extraer(rom.ruta);
            log(r.ok ? 'listo: reinicia el servidor del juego para jugar con el mapa nuevo' : `el extractor falló:\n${r.salida}`);
            return enviar(r.ok ? 200 : 500, r);
          } catch (e) { return enviar(500, { ok: false, salida: e.message }); } finally { aplicando = false; }
        });
      }
      if (req.method === 'GET' && ruta === '/api/proyectos') return enviar(200, listaProyectos());
      const aprende = /^\/api\/aprende\/(\d{1,5})$/.exec(ruta);
      if (req.method === 'GET' && aprende) {
        const sp = Number(aprende[1]);
        if (!combate.especie(sp)?.sel) return error(404, 'Esa especie no existe.');
        return enviar(200, [...(combate.aprende[sp] ?? [])].filter((m) => combate.mov(m)).sort((a, b) => a - b));
      }
      const p = /^\/api\/proyectos\/([a-z0-9-]{1,32})$/.exec(ruta);
      if (!p || !NOMBRE_PROYECTO.test(p[1])) return error(404, 'No existe.');
      if (req.method === 'GET') {
        try { return enviar(200, fs.readFileSync(archivoDe(p[1]))); } catch { return error(404, 'Ese proyecto no existe.'); }
      }
      if (req.method !== 'PUT') return error(405, 'Método no permitido.');
      return leerJson(MAX_CUERPO, (crudo) => {
        try { return enviar(200, guardar(p[1], crudo)); } catch (e) { log(`no pude guardar ${p[1]}: ${e.message}`); return error(500, 'No pude guardar el archivo.'); }
      });
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') return error(405, 'Método no permitido.');
    // la página del editor, las reglas del juego (qué se puede pisar) y los mapas, sprites e iconos (solo leer)
    let archivo = null;
    if (ruta === '/' || ruta === '/index.html') archivo = path.join(AQUI, 'publico', 'index.html');
    else if (ruta === '/isla' || ruta === '/isla.html') archivo = path.join(AQUI, 'publico', 'isla.html');
    else if (['/editor.js', '/editor.css', '/isla.js', '/revisarIsla.js'].includes(ruta)) archivo = path.join(AQUI, 'publico', ruta.slice(1));
    else if (ruta === '/reglas.js') archivo = path.join(APP, 'publico', 'reglas.js');
    else if (ruta === '/datos/npcs.png') archivo = path.join(DATOS, 'npcs.png');
    else if (ruta === '/datos/combate/iconos.png') archivo = path.join(DATOS, 'combate', 'iconos.png');
    else {
      const m = /^\/datos\/mapas\/(\d{1,3}\.\d{1,3})(\.json|-abajo\.png|-arriba\.png|-piezas\.png|-piezas\.json)$/.exec(ruta);
      if (m && (deIsla.has(m[1]) || (deRegion.has(m[1]) && !m[2].includes('piezas')))) archivo = path.join(DATOS, 'mapas', `${m[1]}${m[2]}`);
    }
    if (!archivo) return error(404, 'No existe.');
    fs.readFile(archivo, (err, datos) => (err ? error(404, 'No existe.') : enviar(200, datos, TIPOS[path.extname(archivo)])));
    return undefined;
  });
  servidor.headersTimeout = 10000;
  servidor.requestTimeout = 30000;
  return {
    servidor,
    escuchar: (puerto = 7394, host = '127.0.0.1') => new Promise((ok, mal) => {
      servidor.once('error', mal);
      servidor.listen(puerto, host, () => ok(servidor.address().port));
    }),
    cerrar: () => new Promise((ok) => servidor.close(ok)),
  };
}

async function main() {
  const op = { puerto: 7394, host: '127.0.0.1' };
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--puerto') op.puerto = Number(args[++i]);
    else if (args[i] === '--host') op.host = args[++i];
    else { console.log('Uso: node herramientas/editor/servidor.mjs [--puerto 7394] [--host 127.0.0.1]'); process.exit(args[i] === '--ayuda' ? 0 : 1); }
  }
  if (!Number.isInteger(op.puerto) || op.puerto < 1 || op.puerto > 65535) { console.error('--puerto debe ser un número entre 1 y 65535'); process.exit(1); }
  if (!['127.0.0.1', '::1', 'localhost'].includes(op.host)) { console.error('El editor solo escucha en tu PC (--host 127.0.0.1).'); process.exit(1); }
  let editor;
  try { editor = crearEditor(); } catch (e) { console.error(`No pude abrir el editor: ${e.message}`); process.exit(1); }
  try { await editor.escuchar(op.puerto, op.host); } catch (e) {
    console.error(e.code === 'EADDRINUSE' ? `El puerto ${op.puerto} ya está en uso (¿ya está abierto el editor?).` : e.message);
    process.exit(1);
  }
  console.log(`Editor de entrenadores: http://localhost:${op.puerto}`);
  console.log(`  Tus proyectos se guardan en ${path.relative(process.cwd(), path.join(APP, 'proyectos')) || 'proyectos'}`);
  console.log('  Ctrl+C para cerrar.');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
