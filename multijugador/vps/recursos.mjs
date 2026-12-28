// Genera el paquete privado de recursos sin recorrer ni copiar cuentas.
import { readdirSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync, renameSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const origen = resolve(process.argv[2] || join(repo, '../quetzal-multi/app/datos'));
const destino = resolve(process.argv[3] || join(repo, '../Quetzal-privado'));
if (destino.toLowerCase().startsWith(resolve(repo).toLowerCase())) throw Error('Guarda los recursos fuera de Git');
const permitidos = /^(?:(?:mapas|audio|combate|anim|interfaz|pokemon|pokemon-shiny|seguidores)\/[a-zA-Z0-9_.\/-]+|(?:indice|habitat|cinematicas|hallazgos|gente|concursos|bases|frente)\.json|(?:personajes|npcs|mudanza)\.png)$/;
const archivos = [];
function listar(dir = '') {
  for (const e of readdirSync(join(origen, dir), { withFileTypes: true })) {
    const ruta = dir + e.name;
    if (e.isSymbolicLink()) throw Error('Enlace en los recursos: ' + ruta);
    if (e.isDirectory()) { if (ruta !== 'propuesta') listar(ruta + '/'); continue; }
    if (!e.isFile() || !permitidos.test(ruta) || !/\.(?:json|png|bin|pcm|ttf|wav|js)$/.test(ruta)
      || /(?:^|\/)(?:local|config|admin|cuentas|regiones|coliseo)\.json$/i.test(ruta)) throw Error('Revisa el recurso ' + ruta);
    archivos.push(ruta);
  }
}
listar();
for (const a of ['indice.json','personajes.png','combate/especies.json','anim/motor.js','anim/rom.bin','audio/muestras.bin']) {
  if (!archivos.includes(a)) throw Error('Falta ' + a);
}
const indice = JSON.parse(readFileSync(join(origen, 'indice.json')));
for (const region of ['hoenn','kanto','johto']) {
  if (!archivos.includes('mapas/' + indice.regiones[region].inicio + '.json')) throw Error('Falta ' + region);
}
mkdirSync(destino, { recursive: true, mode: 0o700 });
const temp = mkdtempSync(join(destino, 'armando-'));
try {
  const lista = join(temp, 'lista.txt'), tgz = join(temp, 'datos.tgz');
  writeFileSync(lista, archivos.join('\n') + '\n');
  execFileSync('tar', ['-czf', tgz, '-T', lista], { cwd: origen, stdio: 'inherit' });
  const datos = readFileSync(tgz);
  const sha = createHash('sha256').update(datos).digest('hex');
  if (!existsSync(tgz) || !datos.length) throw Error('Paquete vacío');
  renameSync(tgz, join(destino, 'datos.tgz'));
  writeFileSync(join(destino, 'datos.sha256'), sha + '  datos.tgz\n');
  console.log(destino, archivos.length, 'archivos,', datos.length, 'bytes');
} finally { rmSync(temp, {recursive:true, force:true}); }
