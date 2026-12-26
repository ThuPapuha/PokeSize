// Preprocesador de C: #include, #define (con parámetros, # y ##), #if/#ifdef/#elif/#else/#endif.
// Devuelve la lista de fichas del archivo con los encabezados incluidos y las macros expandidas.
import fs from 'node:fs';
import path from 'node:path';
import { fichas, valorNumero, valorCaracter } from './lexico.mjs';

// Quita comentarios (respetando cadenas) dejando los saltos de línea, y une las líneas con "\"
function limpiar(texto) {
  let r = '';
  const n = texto.length;
  for (let i = 0; i < n; i++) {
    const c = texto[i];
    if (c === '"' || c === '\'') {
      let j = i + 1;
      while (j < n && texto[j] !== c && texto[j] !== '\n') { if (texto[j] === '\\') j++; j++; }
      r += texto.slice(i, j + 1);
      i = j;
    } else if (c === '/' && texto[i + 1] === '/') {
      while (i < n && texto[i] !== '\n') i++;
      i--;
    } else if (c === '/' && texto[i + 1] === '*') {
      const f = texto.indexOf('*/', i + 2);
      const trozo = texto.slice(i, f < 0 ? n : f + 2);
      r += ' ' + '\n'.repeat((trozo.match(/\n/g) || []).length);
      i = (f < 0 ? n : f + 2) - 1;
    } else r += c;
  }
  // continuación de línea: se junta pero se conservan los saltos al final para no perder la cuenta
  return r.replace(/\\\r?\n/g, ' ');
}

export class Preprocesador {
  constructor({ rutas = [], fijas = [], avisar = () => {} } = {}) {
    this.rutas = rutas;
    this.macros = new Map();
    this.unaVez = new Set();
    this.avisar = avisar;
    for (const d of fijas) this.definir(d, true);
  }

  // "NOMBRE(a, b) cuerpo" o "NOMBRE cuerpo"
  definir(texto, fija = false) {
    const m = texto.match(/^\s*(\w+)(\(([^)]*)\))?\s?([\s\S]*)$/);
    if (!m) return;
    const nombre = m[1];
    if (this.macros.get(nombre)?.fija && !fija) return;
    let params = null, variadica = false;
    if (m[2] !== undefined) {
      params = m[3].split(',').map((p) => p.trim()).filter(Boolean);
      if (params.at(-1) === '...') { params.pop(); variadica = true; } else if (params.at(-1)?.endsWith('...')) { params[params.length - 1] = params.at(-1).slice(0, -3).trim(); variadica = 'nombrada'; }
    }
    this.macros.set(nombre, { params, variadica, cuerpo: fichas(m[4] || ''), fija });
  }

  buscar(nombre, desde) {
    for (const d of [desde, ...this.rutas]) {
      const p = path.join(d, nombre);
      if (fs.existsSync(p) && fs.statSync(p).isFile()) return p;
    }
    return null;
  }

  // Procesa un archivo; devuelve fichas
  procesar(ruta, salida = []) {
    const abs = path.resolve(ruta);
    if (this.unaVez.has(abs)) return salida;
    const texto = limpiar(fs.readFileSync(abs, 'utf8'));
    const lineas = texto.split('\n');
    const arch = path.basename(abs);
    const pila = []; // { activo, tomado, padre }
    const activo = () => pila.every((p) => p.activo);
    let pendiente = '', lin0 = 1;
    const volcar = () => {
      if (pendiente.trim()) for (const f of this.expandir(fichas(pendiente, arch, lin0))) salida.push(f);
      pendiente = '';
    };
    for (let n = 0; n < lineas.length; n++) {
      const linea = lineas[n];
      const d = linea.match(/^\s*#\s*(\w*)\s?(.*)$/);
      if (!d) {
        if (activo()) { if (!pendiente) lin0 = n + 1; pendiente += linea + '\n'; } else if (pendiente) pendiente += '\n';
        continue;
      }
      const [, dir, resto] = d;
      // las condiciones se evalúan aunque estemos dentro de una rama inactiva (para la pila)
      if (dir === 'if' || dir === 'ifdef' || dir === 'ifndef') {
        if (!activo()) { pila.push({ activo: false, tomado: true }); continue; }
        volcar();
        let v;
        if (dir === 'ifdef') v = this.macros.has(resto.trim().split(/\s/)[0]);
        else if (dir === 'ifndef') v = !this.macros.has(resto.trim().split(/\s/)[0]);
        else v = this.evaluar(resto, arch, n + 1);
        pila.push({ activo: v, tomado: v });
        continue;
      }
      if (dir === 'elif') {
        const p = pila.at(-1);
        if (!p) continue;
        const padreActivo = pila.slice(0, -1).every((x) => x.activo);
        if (p.tomado || !padreActivo) { p.activo = false; continue; }
        volcar();
        p.activo = this.evaluar(resto, arch, n + 1);
        p.tomado = p.activo;
        continue;
      }
      if (dir === 'else') {
        const p = pila.at(-1);
        if (!p) continue;
        if (activo()) volcar();
        p.activo = !p.tomado;
        p.tomado = true;
        continue;
      }
      if (dir === 'endif') { if (activo()) volcar(); pila.pop(); continue; }
      if (!activo()) continue;
      volcar();
      if (dir === 'define') this.definir(resto);
      else if (dir === 'undef') { const k = resto.trim(); if (!this.macros.get(k)?.fija) this.macros.delete(k); }
      else if (dir === 'include') {
        const q = resto.trim();
        const m = q.match(/^"([^"]+)"/);
        if (!m) continue; // <sistema>
        const p = this.buscar(m[1], path.dirname(abs));
        if (!p) { this.avisar(`no encuentro ${m[1]} (desde ${arch})`); continue; }
        this.procesar(p, salida);
      } else if (dir === 'pragma') { if (/^\s*once/.test(resto)) this.unaVez.add(abs); }
      // error, warning, line: se ignoran
    }
    volcar();
    return salida;
  }

  evaluar(texto, arch, lin) {
    let fs0 = fichas(texto, arch, lin);
    // defined X / defined(X)
    const pre = [];
    for (let i = 0; i < fs0.length; i++) {
      const f = fs0[i];
      if (f.t === 'id' && f.v === 'defined') {
        let nombre;
        if (fs0[i + 1]?.v === '(') { nombre = fs0[i + 2]?.v; i += 3; } else { nombre = fs0[i + 1]?.v; i += 1; }
        pre.push({ t: 'num', v: this.macros.has(nombre) ? '1' : '0' });
      } else pre.push(f);
    }
    fs0 = this.expandir(pre);
    let js = '';
    for (const f of fs0) {
      if (f.t === 'num') js += ` ${valorNumero(f.v)}`;
      else if (f.t === 'chr') js += ` ${valorCaracter(f.v)}`;
      else if (f.t === 'id') js += ' 0';
      else if (f.t === 'p' && /^(\(|\)|\+|-|\*|\/|%|<<|>>|<|>|<=|>=|==|!=|&|\||\^|&&|\|\||!|~|\?|:)$/.test(f.v)) js += ` ${f.v}`;
      else { this.avisar(`#if raro en ${arch}:${lin}: ${texto}`); return false; }
    }
    if (!/^[\d\s()+\-*/%<>=!&|^~?:]*$/.test(js)) return false;
    try { return Boolean(Function(`return (${js.replace(/\//g, '/')});`)()); } catch { this.avisar(`#if inválido en ${arch}:${lin}: ${texto}`); return false; }
  }

  // Expansión de macros (algoritmo con conjuntos de "ocultas" para evitar recursión infinita)
  expandir(entrada) {
    const pend = entrada.slice().reverse();
    const out = [];
    while (pend.length) {
      const f = pend.pop();
      if (f.t !== 'id' || !this.macros.has(f.v) || f.oc?.has(f.v)) { out.push(f); continue; }
      const m = this.macros.get(f.v);
      const oc = new Set(f.oc || []);
      oc.add(f.v);
      if (m.params === null) {
        const r = this.sustituir(m, null, oc, f);
        for (let k = r.length - 1; k >= 0; k--) pend.push(r[k]);
        continue;
      }
      if (pend.at(-1)?.v !== '(') { out.push(f); continue; }
      // juntar argumentos
      const guardado = [];
      guardado.push(pend.pop()); // '('
      const args = [[]];
      let prof = 1, ok = false;
      while (pend.length) {
        const g = pend.pop();
        guardado.push(g);
        if (g.v === '(' && g.t === 'p') prof++;
        else if (g.v === ')' && g.t === 'p') { prof--; if (!prof) { ok = true; break; } }
        if (g.v === ',' && g.t === 'p' && prof === 1) { args.push([]); continue; }
        args.at(-1).push(g);
      }
      if (!ok) { out.push(f); for (const g of guardado) out.push(g); continue; }
      const r = this.sustituir(m, args, oc, f);
      for (let k = r.length - 1; k >= 0; k--) pend.push(r[k]);
    }
    return out;
  }

  sustituir(m, args, oc, origen) {
    const indice = (v) => (m.params ? m.params.indexOf(v) : -1);
    const nP = m.params ? m.params.length : 0;
    let cuerpo = m.cuerpo;
    // __VA_OPT__(x): x solo si hay argumentos variables
    if (m.variadica && cuerpo.some((t) => t.v === '__VA_OPT__')) {
      const hayVa = args && args.slice(m.variadica === 'nombrada' ? nP - 1 : nP).some((a) => a.length);
      const q = [];
      for (let i = 0; i < cuerpo.length; i++) {
        if (cuerpo[i].v === '__VA_OPT__' && cuerpo[i + 1]?.v === '(') {
          let prof = 0, j = i + 1;
          for (; j < cuerpo.length; j++) { if (cuerpo[j].v === '(') prof++; else if (cuerpo[j].v === ')' && !--prof) break; }
          if (hayVa) q.push(...cuerpo.slice(i + 2, j));
          i = j;
        } else q.push(cuerpo[i]);
      }
      cuerpo = q;
    }
    const argDe = (v) => {
      if (m.variadica === true && v === '__VA_ARGS__') return unir(args.slice(nP));
      if (m.variadica === 'nombrada' && v === m.params.at(-1)) return unir(args.slice(nP - 1));
      const i = indice(v);
      return i >= 0 ? (args[i] || []) : null;
    };
    const unir = (lista) => {
      const r = [];
      lista.forEach((a, i) => { if (i) r.push({ t: 'p', v: ',' }); r.push(...a); });
      return r;
    };
    const expandidos = new Map();
    let r = [];
    for (let i = 0; i < cuerpo.length; i++) {
      const t = cuerpo[i];
      if (args && t.v === '#' && t.t === 'p' && cuerpo[i + 1]?.t === 'id' && argDe(cuerpo[i + 1].v)) {
        const a = argDe(cuerpo[i + 1].v);
        r.push({ t: 'str', v: JSON.stringify(a.map((x) => x.v).join(' ')) });
        i++;
        continue;
      }
      const a = args && t.t === 'id' ? argDe(t.v) : null;
      if (a) {
        const pegado = cuerpo[i + 1]?.v === '##' || cuerpo[i - 1]?.v === '##';
        if (pegado) r.push(...a.map((x) => ({ ...x })));
        else {
          if (!expandidos.has(t.v)) expandidos.set(t.v, this.expandir(a));
          r.push(...expandidos.get(t.v).map((x) => ({ ...x })));
        }
        continue;
      }
      r.push({ ...t });
    }
    // ##
    if (r.some((x) => x.v === '##' && x.t === 'p')) {
      const q = [];
      for (let i = 0; i < r.length; i++) {
        if (r[i].v === '##' && r[i].t === 'p' && q.length && r[i + 1]) {
          const izq = q.pop(), der = r[i + 1];
          q.push(...fichas(String(izq.v) + String(der.v)));
          i++;
        } else q.push(r[i]);
      }
      r = q;
    }
    for (const x of r) {
      x.oc = x.oc ? new Set([...x.oc, ...oc]) : oc;
      x.arch = origen.arch;
      x.lin = origen.lin;
      x.ini = false;
    }
    return r;
  }
}
