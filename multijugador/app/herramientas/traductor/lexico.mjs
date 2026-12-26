// Analizador léxico de C (lo justo para el código de pokeemerald-expansion).
// Cada ficha: { t: 'id' | 'num' | 'str' | 'chr' | 'p' (puntuación), v, ini (empieza línea), arch, lin }
const PUNTUACION = [
  '>>=', '<<=', '...', '->', '++', '--', '<<', '>>', '<=', '>=', '==', '!=', '&&', '||', '+=', '-=', '*=', '/=', '%=',
  '&=', '|=', '^=', '##', '#', '?', ':', ';', ',', '.', '(', ')', '[', ']', '{', '}', '+', '-', '*', '/', '%', '&', '|',
  '^', '!', '~', '<', '>', '=',
];

export function fichas(texto, arch = '', lin0 = 1) {
  const r = [];
  let i = 0, lin = lin0, ini = true;
  const n = texto.length;
  while (i < n) {
    const c = texto[i];
    if (c === '\n') { lin++; ini = true; i++; continue; }
    if (c === ' ' || c === '\t' || c === '\r' || c === '\f' || c === '\v') { i++; continue; }
    if (c === '/' && texto[i + 1] === '/') { while (i < n && texto[i] !== '\n') i++; continue; }
    if (c === '/' && texto[i + 1] === '*') {
      const f = texto.indexOf('*/', i + 2);
      const fin = f < 0 ? n : f + 2;
      for (let k = i; k < fin; k++) if (texto[k] === '\n') lin++;
      i = fin;
      continue;
    }
    const base = { ini, arch, lin };
    ini = false;
    if (/[A-Za-z_]/.test(c)) {
      let j = i + 1;
      while (j < n && /\w/.test(texto[j])) j++;
      r.push({ t: 'id', v: texto.slice(i, j), ...base });
      i = j;
      continue;
    }
    if (/\d/.test(c) || (c === '.' && /\d/.test(texto[i + 1]))) {
      let j = i + 1;
      while (j < n && /[\w.]/.test(texto[j])) j++;
      r.push({ t: 'num', v: texto.slice(i, j), ...base });
      i = j;
      continue;
    }
    if (c === '"' || c === '\'') {
      let j = i + 1;
      while (j < n && texto[j] !== c) { if (texto[j] === '\\') j++; j++; }
      r.push({ t: c === '"' ? 'str' : 'chr', v: texto.slice(i, j + 1), ...base });
      i = j + 1;
      continue;
    }
    let p = null;
    for (const q of PUNTUACION) if (texto.startsWith(q, i)) { p = q; break; }
    if (!p) { i++; continue; } // carácter raro: se ignora
    r.push({ t: 'p', v: p, ...base });
    i += p.length;
  }
  return r;
}

// Valor numérico de un literal de C (sin sufijos u/l)
export function valorNumero(v) {
  const s = v.replace(/[uUlL]+$/, '');
  if (/^0[xX]/.test(s)) return parseInt(s.slice(2), 16);
  if (/^0[bB]/.test(s)) return parseInt(s.slice(2), 2);
  if (/^0\d+$/.test(s)) return parseInt(s, 8);
  return Number(s);
}

// Valor de un literal de carácter ('a', '\n', '\x12')
export function valorCaracter(v) {
  const s = v.slice(1, -1);
  if (s[0] !== '\\') return s.codePointAt(0) ?? 0;
  const e = { n: 10, t: 9, r: 13, 0: 0, '\\': 92, '\'': 39, '"': 34, a: 7, b: 8, f: 12, v: 11 };
  if (s[1] === 'x') return parseInt(s.slice(2), 16);
  if (/[0-7]/.test(s[1]) && s.length > 2) return parseInt(s.slice(1), 8);
  return e[s[1]] ?? s.codePointAt(1);
}
