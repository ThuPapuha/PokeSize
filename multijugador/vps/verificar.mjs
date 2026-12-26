// CI y preparación local. La lista se obtiene del índice de Git, no de gitignore.
import { execFileSync } from 'node:child_process';
import { readFileSync, lstatSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const raiz = fileURLToPath(new URL('../', import.meta.url));
const archivos = execFileSync('git', ['ls-files', '-z', '--', '.'], { cwd: raiz, encoding: 'utf8' }).split('\0').filter(Boolean);
if (!archivos.includes('app/servidor/servidor.mjs')) throw Error('Faltan archivos en el índice de Git');
for (const f of archivos) {
  const p = join(raiz, f);
  if (!lstatSync(p).isFile() || /(^|\/)(datos|cuentas|privado|node_modules|\.env[^/]*|id_[^/]*|(?:local|config|admin|coliseo|regiones)\.json)(\/|$)/i.test(f)
    || !/\.(?:js|mjs|json|md|html|svg|png|css|sh|ps1|service|timer|gitignore|gitattributes)$/.test(f)) {
    throw Error('Archivo inesperado en Git: ' + f);
  }
  if (f.endsWith('.json')) JSON.parse(readFileSync(p, 'utf8'));
  if (!f.endsWith('.png') && /-----BEGIN (?:OPENSSH |RSA |EC )?PRIVATE KEY-----|github_pat_[A-Za-z0-9_]{60,}|ghp_[a-zA-Z0-9]{36}/.test(readFileSync(p, 'utf8'))) {
    throw Error('Posible credencial en ' + f);
  }
}
console.log(archivos.length, 'archivos revisados');
