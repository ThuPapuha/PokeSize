// Generador: árbol de C (sintaxis.mjs) → JavaScript que corre sobre una memoria plana como la del GBA.
// Cada variable global vive en una dirección; los punteros son números de 32 bits; las estructuras se leen
// y escriben con el mismo acomodo que usa GCC para ARM. Así el código traducido puede leer los datos
// originales de la ROM (plantillas, guiones, gráficos) tal cual están.
import { int, VOID, S32 } from './sintaxis.mjs';

const U8 = int('u8', 8, false), U16 = int('u16', 16, false), U32 = int('u32', 32, false);
const S64 = int('s64', 64, true), U64 = int('u64', 64, false);
const FLOAT = { k: 'float' };
const ptr = (a) => ({ k: 'ptr', a });

const esInt = (t) => t.k === 'int';
const esArit = (t) => t.k === 'int' || t.k === 'float';
const esPtr = (t) => t.k === 'ptr';
const esEscalar = (t) => esArit(t) || esPtr(t);
const promover = (t) => (t.k === 'int' && t.bits < 32 ? S32 : t);

function comun(a, b) {
  if (a.k === 'float' || b.k === 'float') return FLOAT;
  if (a.k === 'ptr' || b.k === 'ptr') return U32;
  a = promover(a); b = promover(b);
  if (a.bits === 64 || b.bits === 64) return (a.bits === 64 && !a.con) || (b.bits === 64 && !b.con) ? U64 : S64;
  return !a.con || !b.con ? U32 : S32;
}

// ¿Un valor ya normalizado del tipo o cabe sin cambiar en el tipo d?
function cabe(o, d) {
  if ((o.k === 'ptr' || o.k === 'fn') && (d.k === 'ptr' || (d.k === 'int' && d.bits === 32 && !d.con))) return true;
  if (o.k === 'int' && o.bits === 32 && !o.con && d.k === 'ptr') return true;
  if (o.k !== 'int' || d.k !== 'int') return false;
  if (o.bits === d.bits && o.con === d.con) return true;
  return d.bits > o.bits && (d.con || !o.con);
}

function norm(js, t) {
  if (t.k === 'ptr' || t.k === 'fn') return `((${js}) >>> 0)`;
  if (t.k !== 'int') return js;
  switch (t.bits) {
    case 8: return t.con ? `((${js}) << 24 >> 24)` : `((${js}) & 255)`;
    case 16: return t.con ? `((${js}) << 16 >> 16)` : `((${js}) & 65535)`;
    case 32: return t.con ? `((${js}) | 0)` : `((${js}) >>> 0)`;
    default: return `Math.trunc(${js})`;
  }
}

// Mismo ajuste, pero con números en el generador
export function normNum(v, t) {
  if (t.k === 'ptr' || t.k === 'fn') return v >>> 0;
  if (t.k !== 'int') return v;
  switch (t.bits) {
    case 8: return t.con ? (v << 24) >> 24 : v & 255;
    case 16: return t.con ? (v << 16) >> 16 : v & 65535;
    case 32: return t.con ? v | 0 : v >>> 0;
    default: return Math.trunc(v);
  }
}

const LEE = { 8: ['$r8', '$r8s'], 16: ['$r16', '$r16s'], 32: ['$r32', '$r32s'] };
const ESCRIBE = { 8: ['$w8', '$w8s'], 16: ['$w16', '$w16s'], 32: ['$w32', '$w32s'] };
const PALABRAS_JS = new Set(['arguments', 'eval', 'this', 'new', 'class', 'function', 'var', 'let', 'in', 'of', 'yield', 'await', 'delete', 'typeof', 'instanceof', 'with', 'export', 'import', 'super', 'null', 'true', 'false', 'try', 'catch', 'finally', 'throw', 'debugger', 'enum', 'package', 'private', 'protected', 'public', 'interface', 'implements', 'static', 'undefined', 'NaN', 'Infinity']);

class ErrorTraduccion extends Error {}
const falla = (m) => { throw new ErrorTraduccion(m); };

// Imagen de bytes de un dato global (con reubicaciones a otros símbolos)
class Imagen {
  constructor() { this.b = new Uint8Array(64); this.n = 0; this.reubicar = []; }
  asegurar(n) {
    if (n > this.b.length) { let m = this.b.length; while (m < n) m *= 2; const c = new Uint8Array(m); c.set(this.b); this.b = c; }
    if (n > this.n) this.n = n;
  }
  escribir(off, bytes, v) { this.asegurar(off + bytes); for (let i = 0; i < bytes; i++) this.b[off + i] = Number((BigInt(Math.trunc(v)) >> BigInt(8 * i)) & 255n); }
  leer(off, bytes) { this.asegurar(off + bytes); let v = 0; for (let i = bytes - 1; i >= 0; i--) v = v * 256 + this.b[off + i]; return v; }
  bits(off, bytes, bit, n, v) {
    const cur = BigInt(this.leer(off, bytes));
    const masc = ((1n << BigInt(n)) - 1n) << BigInt(bit);
    const nuevo = (cur & ~masc) | ((BigInt(Math.trunc(v)) << BigInt(bit)) & masc);
    this.escribir(off, bytes, Number(nuevo));
  }
}

export class Generador {
  constructor({ unidades, direcciones = new Map(), alias = new Map(), pegamento = new Set(), soloDatos = new Set(), avisar = () => {} }) {
    this.alias = alias; // clave de símbolo -> otras direcciones de la ROM donde está la misma función
    this.unidades = unidades;
    this.soloDatos = soloDatos; // archivos de los que solo se toman datos (sus funciones van a mano)
    this.usos = new Map(); // clave de función -> { refs: Set de datos, llamadas: Set de funciones }
    this.dir = direcciones; // clave de símbolo -> dirección fija (en la ROM)
    this.pegamento = pegamento; // funciones que se escriben a mano aunque exista su código
    this.avisar = avisar;
    this.fnGlobales = new Map();
    this.datosGlobales = new Map();
    for (const u of unidades) {
      for (const [n, f] of u.an.funciones) if (f.cuerpo && !f.static && !this.fnGlobales.has(n) && !soloDatos.has(f.arch)) this.fnGlobales.set(n, { u, f });
      for (const [n, g] of u.an.globales) if (!g.extern && !g.static && g.tipo.k !== 'fn' && !this.datosGlobales.has(n)) this.datosGlobales.set(n, { u, g });
    }
    this.simbolos = new Map();
    this.cola = [];
    this.funcionesJs = [];
    this.nombresJs = new Set();
    this.cadenas = new Map();
    this.literales = 0;
    this.errores = [];
    this.sinDefinir = new Map(); // nombre -> veces
  }

  // ------------------------------------------------------------------ símbolos
  jsLibre(base) {
    let n = base.replace(/[^\w$]/g, '_');
    if (PALABRAS_JS.has(n)) n += '_';
    let k = n, i = 2;
    while (this.nombresJs.has(k)) k = `${n}_${i++}`;
    this.nombresJs.add(k);
    return k;
  }

  simFuncion(nombre, u, f) {
    let clave, def;
    if (this.pegamento.has(nombre) || (f.static && this.soloDatos.has(f.arch))) { clave = nombre; def = null; }
    else if (f.static && f.cuerpo) { clave = `${f.arch}:${nombre}`; def = { u, f }; }
    else { clave = nombre; def = this.fnGlobales.get(nombre) ?? null; }
    let s = this.simbolos.get(clave);
    if (!s) {
      const corto = f.static ? `${nombre}$${String(f.arch).replace(/\.\w+$/, '').replace(/^battle_anim_?/, '') || 'anim'}` : nombre;
      s = { clave, clase: 'fn', nombre, tipo: (def?.f ?? f).tipo, def, js: def ? this.jsLibre(corto) : null, pegamento: !def };
      this.simbolos.set(clave, s);
      if (def) this.cola.push(s);
    }
    return s;
  }

  simDato(nombre, u, g) {
    let clave, def;
    if (g.static) { clave = `${g.arch}:${nombre}`; def = { u, g }; }
    else { clave = nombre; def = this.datosGlobales.get(nombre) ?? null; }
    if (def && JSON.stringify(def.g.init ?? '').includes('"__INCBIN__"')) def = null; // datos binarios: están en la ROM
    let s = this.simbolos.get(clave);
    if (!s) {
      const fija = this.dir.get(clave);
      s = { clave, clase: 'dato', nombre, tipo: (def?.g ?? g).tipo, def, u: def?.u ?? u, fija, constante: Boolean((def?.g ?? g).const) };
      this.simbolos.set(clave, s);
      if (def?.g.init && s.tipo.k === 'arr' && s.tipo.n == null) {
        const [u0, fx0] = [this.u, this.fx];
        this.u = def.u; this.fx = null;
        try { s.tipo = { ...s.tipo, n: this.contar(s.tipo, def.g.init) }; } finally { this.u = u0; this.fx = fx0; }
      }
      if (def && fija == null) this.cola.push(s);
    }
    return s;
  }

  // identificador global visto desde la unidad u
  simbolo(nombre, u) {
    const g = u.an.globales.get(nombre);
    if (g && g.tipo.k !== 'fn') return this.simDato(nombre, u, g);
    const f = u.an.funciones.get(nombre);
    if (f) return this.simFuncion(nombre, u, f);
    return null;
  }

  cadena(texto) {
    let s = this.cadenas.get(texto);
    if (!s) {
      const clave = `$cadena${this.cadenas.size}`;
      const img = new Imagen();
      const bytes = Buffer.from(texto, 'latin1');
      for (let i = 0; i < bytes.length; i++) img.escribir(i, 1, bytes[i]);
      img.escribir(bytes.length, 1, 0);
      s = { clave, clase: 'dato', nombre: clave, tipo: { k: 'arr', a: U8, n: bytes.length + 1 }, constante: true, img };
      this.simbolos.set(clave, s);
      this.cadenas.set(texto, s);
    }
    return s.clave;
  }

  // ------------------------------------------------------------------ tipos
  tam(t) {
    if (t.k === 'void' || t.k === 'fn') return 1;
    if (t.k === 'arr' && t.n == null) return 0;
    return this.u.an.tamano(t);
  }
  campo(ts, nombre) {
    if (ts.k !== 'struct') falla(`acceso a .${nombre} de algo que no es estructura`);
    const s = this.u.an.structs.get(`${ts.union ? 'union' : 'struct'} ${ts.n}`);
    if (!s) falla(`estructura desconocida ${ts.n}`);
    const d = this.u.an.disposicion(ts);
    for (const c of d.campos) {
      if (c.n === nombre) return { off: c.off, tipo: c.tipo, bits: c.bits, bit: c.bit, unidad: c.bits != null ? this.u.an.tamano(c.tipo) : 0 };
      if (c.n === null && c.tipo.k === 'struct' && c.bits == null) { const r = this.campo(c.tipo, nombre); if (r) return { ...r, off: r.off + c.off }; }
    }
    return null;
  }

  // ------------------------------------------------------------------ funciones
  generar() {
    while (this.cola.length) {
      const s = this.cola.shift();
      this.u = s.def.u;
      try {
        if (s.clase === 'fn') this.funcionesJs.push(this.funcion(s));
        else this.dato(s);
      } catch (e) {
        if (!(e instanceof ErrorTraduccion) && !(e instanceof Error)) throw e;
        this.errores.push(`${s.clave}: ${e.message}${e instanceof ErrorTraduccion ? '' : `\n${e.stack.split('\n').slice(1, 3).join('\n')}`}`);
        if (s.clase === 'fn') this.funcionesJs.push(`function ${s.js}() { $fallo(${JSON.stringify(`${s.nombre}: ${e.message}`)}); }`);
        else s.img = new Imagen();
      }
    }
  }

  funcion(s) {
    const f = s.def.f;
    const fx = {
      s, ret: f.tipo.ret, vars: [], temps: 0, marco: 0, ambitos: [new Map()], direccionados: new Set(), prologo: [], usados: new Set(), refs: new Set(), llamadas: new Set(), punteros: new Set(),
    };
    this.fx = fx;
    this.usos.set(s.clave, { refs: fx.refs, llamadas: fx.llamadas, punteros: fx.punteros });
    this.buscarDirecciones(f.cuerpo, fx.direccionados);
    const params = [];
    (f.params || []).forEach((n, i) => {
      let t = f.tipo.params[i];
      if (t.k === 'arr') t = ptr(t.a);
      const js = this.local(n ?? `p${i}`);
      params.push(js);
      if (!n) return;
      if (t.k === 'struct') {
        const off = this.reservar(t);
        fx.prologo.push(`$copiar($fp + ${off}, ${js}, ${this.tam(t)});`);
        fx.ambitos[0].set(n, { k: 'mem', off, t });
      } else if (fx.direccionados.has(n)) {
        const off = this.reservar(t);
        fx.prologo.push(`${this.escribe(t)}($fp + ${off}, ${js});`);
        fx.ambitos[0].set(n, { k: 'mem', off, t });
      } else fx.ambitos[0].set(n, { k: 'var', js, t });
    });
    const cuerpo = this.sentencias(f.cuerpo.cuerpo, '    ');
    let r = `function ${s.js}(${params.join(', ')}) {\n`;
    const decl = [...fx.vars.map((v) => `${v} = 0`), ...Array.from({ length: fx.temps }, (_, i) => `$$${i}`)];
    if (decl.length) r += `  let ${decl.join(', ')};\n`;
    if (fx.marco) {
      const marco = (fx.marco + 3) & ~3;
      r += `  const $fp = $pila(${marco});\n  try {\n${fx.prologo.map((l) => `    ${l}\n`).join('')}${cuerpo}  } finally { $suelta(${marco}); }\n`;
    } else r += cuerpo.replace(/^ {2}/gm, '');
    return `${r}}`;
  }

  // valor de una condición si es constante (como hace GCC, la rama muerta no se traduce)
  siConstante(e) {
    try {
      const r = this.cte(e);
      return r.v != null ? Boolean(r.v) : null;
    } catch { return null; }
  }

  // nombres de locales a los que se les toma la dirección (van a la pila de memoria)
  buscarDirecciones(n, set) {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) { for (const x of n) this.buscarDirecciones(x, set); return; }
    if (n.k === 'un' && n.op === '&') {
      let a = n.a;
      while (a.k === 'paren') a = a.e;
      if (a.k === 'id') set.add(a.v);
    }
    for (const k in n) if (k !== 'tipo' && n[k] && typeof n[k] === 'object') this.buscarDirecciones(n[k], set);
  }

  local(nombre) {
    const js = this.jsLocal(nombre);
    return js;
  }
  jsLocal(nombre) {
    const fx = this.fx;
    let k = `$${nombre}`, i = 2;
    while (fx.usados.has(k)) k = `$${nombre}_${i++}`;
    fx.usados.add(k);
    return k;
  }
  reservar(t) {
    const fx = this.fx;
    const a = Math.max(1, Math.min(4, t.k === 'arr' || t.k === 'struct' ? this.u.an.alineacion(t) : this.tam(t)));
    fx.marco = Math.ceil(fx.marco / a) * a;
    const off = fx.marco;
    fx.marco += Math.max(1, this.tam(t));
    return off;
  }
  temp() { return `$$${this.fx.temps++}`; } // los locales de C son $nombre; los temporales, $$n

  buscarLocal(nombre) {
    const a = this.fx.ambitos;
    for (let i = a.length - 1; i >= 0; i--) if (a[i].has(nombre)) return a[i].get(nombre);
    return null;
  }

  // ------------------------------------------------------------------ sentencias
  sentencias(lista, ind) {
    let r = '';
    for (const s of lista) r += this.sentencia(s, ind);
    return r;
  }

  sentencia(s, ind) {
    switch (s.k) {
      case 'bloque': {
        this.fx.ambitos.push(new Map());
        const r = `${ind}{\n${this.sentencias(s.cuerpo, `${ind}  `)}${ind}}\n`;
        this.fx.ambitos.pop();
        return r;
      }
      case 'vacia': return '';
      case 'decl': return this.declaracion(s, ind);
      case 'expr': return `${ind}${this.ex(s.e, true).js};\n`;
      case 'if': {
        const k = this.siConstante(s.c);
        if (k !== null) return k ? this.sentencia(s.s, ind) : s.sino ? this.sentencia(s.sino, ind) : '';
        let r = `${ind}if (${this.cond(s.c)}) {\n${this.cuerpo(s.s, ind)}${ind}}`;
        if (s.sino) r += ` else {\n${this.cuerpo(s.sino, ind)}${ind}}`;
        return `${r}\n`;
      }
      case 'while': return `${ind}while (${this.cond(s.c)}) {\n${this.cuerpo(s.s, ind)}${ind}}\n`;
      case 'do': return `${ind}do {\n${this.cuerpo(s.s, ind)}${ind}} while (${this.cond(s.c)});\n`;
      case 'for': {
        this.fx.ambitos.push(new Map());
        let ini = '';
        let pre = '';
        if (s.ini?.k === 'decl') pre = this.declaracion(s.ini, ind);
        else if (s.ini) ini = this.ex(s.ini.e, true).js;
        const c = s.c ? this.cond(s.c) : '';
        const paso = s.paso ? this.ex(s.paso, true).js : '';
        const r = `${pre}${ind}for (${ini}; ${c}; ${paso}) {\n${this.cuerpo(s.s, ind)}${ind}}\n`;
        this.fx.ambitos.pop();
        return r;
      }
      case 'switch': return this.selector(s, ind);
      case 'case': case 'default': falla('case fuera de un switch simple');
      // falls through
      case 'break': return `${ind}break;\n`;
      case 'continue': return `${ind}continue;\n`;
      case 'return': {
        if (!s.e) return `${ind}return;\n`;
        if (this.fx.ret.k === 'void') return `${ind}{ ${this.ex(s.e, true).js}; return; }\n`;
        if (this.fx.ret.k === 'struct') falla('devolver estructuras no está soportado');
        return `${ind}return ${this.conv(this.ex(s.e), this.fx.ret)};\n`;
      }
    }
    falla(`sentencia desconocida ${s.k}`);
  }

  cuerpo(s, ind) {
    if (s.k === 'bloque') {
      this.fx.ambitos.push(new Map());
      const r = this.sentencias(s.cuerpo, `${ind}  `);
      this.fx.ambitos.pop();
      return r;
    }
    return this.sentencia(s, `${ind}  `);
  }

  selector(s, ind) {
    const d = this.ex(s.e);
    const td = promover(d.t);
    const cuerpo = s.s.k === 'bloque' ? s.s.cuerpo : [s.s];
    // los rangos grandes (case 17 ... INT_MAX) se llevan a su primer valor
    let disc = this.conv(d, td);
    const grandes = cuerpo.filter((x) => x.k === 'case' && x.hasta).map((x) => [normNum(this.cteNum(x.e), td), normNum(this.cteNum(x.hasta), td)]).filter(([a, b]) => b - a > 256);
    if (grandes.length) {
      const t = this.temp();
      disc = `(${t} = ${disc}, ${grandes.reduceRight((acc, [a, b]) => `(${t} >= ${a} && ${t} <= ${b} ? ${a} : ${acc})`, t)})`;
    }
    let r = `${ind}switch (${disc}) {\n`;
    this.fx.ambitos.push(new Map());
    for (const x of cuerpo) {
      if (x.k === 'case') {
        const a = normNum(this.cteNum(x.e), td);
        if (x.hasta) {
          const b = normNum(this.cteNum(x.hasta), td);
          if (b - a > 256) r += `${ind}  case ${a}:\n`;
          else for (let v = a; v <= b; v++) r += `${ind}  case ${v}:\n`;
        } else r += `${ind}  case ${a}:\n`;
      } else if (x.k === 'default') r += `${ind}  default:\n`;
      else r += this.sentencia(x, `${ind}    `);
    }
    this.fx.ambitos.pop();
    return `${r}${ind}}\n`;
  }

  declaracion(s, ind) {
    let r = '';
    const amb = this.fx.ambitos.at(-1);
    for (const d of s.decls) {
      if (!d.nombre) continue;
      let t = d.tipo;
      if (t.k === 'fn') continue; // prototipo local
      if (t.k === 'arr' && t.n == null && d.init) t = { ...t, n: this.contar(t, d.init) };
      if (s.static) {
        const clave = `${this.fx.s.clave}#${d.nombre}#${this.simbolos.size}`;
        const sim = { clave, clase: 'dato', nombre: d.nombre, tipo: t, def: { u: this.u, g: { tipo: t, init: d.init } }, u: this.u, constante: Boolean(d.const) };
        this.simbolos.set(clave, sim);
        this.cola.push(sim);
        amb.set(d.nombre, { k: 'glob', sim });
        continue;
      }
      if (t.k === 'arr' || t.k === 'struct' || this.fx.direccionados.has(d.nombre)) {
        const off = this.reservar(t);
        amb.set(d.nombre, { k: 'mem', off, t });
        if (d.init) r += this.iniciarMemoria(`($fp + ${off})`, t, d.init, ind);
      } else {
        const js = this.jsLocal(d.nombre);
        this.fx.vars.push(js);
        amb.set(d.nombre, { k: 'var', js, t });
        if (d.init) r += `${ind}${js} = ${this.conv(this.ex(d.init), t)};\n`;
      }
    }
    return r;
  }

  // Inicializa en memoria (en tiempo de ejecución) un local agregado
  iniciarMemoria(dir, t, init, ind) {
    if (t.k !== 'arr' && t.k !== 'struct') return `${ind}${this.escribe(t)}(${dir}, ${this.conv(this.ex(init), t)});\n`;
    if (init.k !== 'init' && init.k !== 'str') {
      const v = this.ex(init);
      return `${ind}$copiar(${dir}, ${v.js}, ${this.tam(t)});\n`;
    }
    let r = `${ind}$llenar(${dir}, 0, ${this.tam(t)});\n`;
    this.recorrerInit(t, init, {
      hoja: (off, sub, valor) => {
        const a = off ? `${dir} + ${off}` : dir;
        if (sub.bits != null) r += `${ind}$wb(${a}, ${sub.unidad}, ${sub.bit}, ${sub.bits}, ${this.conv(this.ex(valor), sub.tipo)});\n`;
        else if (sub.tipo.k === 'struct') r += `${ind}$copiar(${a}, ${this.ex(valor).js}, ${this.tam(sub.tipo)});\n`;
        else r += `${ind}${this.escribe(sub.tipo)}(${a}, ${this.conv(this.ex(valor), sub.tipo)});\n`;
      },
      cadena: (off, sub, texto) => {
        const b = Buffer.from(texto, 'latin1');
        for (let i = 0; i < b.length; i++) r += `${ind}$w8(${dir} + ${off + i}, ${b[i]});\n`;
      },
    });
    return r;
  }

  // ------------------------------------------------------------------ inicializadores (comunes a datos y locales)
  subobjeto(t, pos) {
    if (t.k === 'arr') {
      if (t.n != null && pos >= t.n) return null;
      return { off: pos * this.tam(t.a), tipo: t.a, bits: null };
    }
    if (t.k === 'struct') {
      const d = this.u.an.disposicion(t);
      const lista = d.campos.filter((c) => c.n !== null || (c.bits == null && c.tipo.k === 'struct'));
      if (t.union && pos > 0 && !this.unionDesignada) return null;
      const c = lista[pos];
      if (!c) return null;
      return { off: c.off, tipo: c.tipo, bits: c.bits, bit: c.bit, unidad: c.bits != null ? this.u.an.tamano(c.tipo) : 0 };
    }
    return null;
  }

  posCampo(t, nombre) {
    const d = this.u.an.disposicion(t);
    const lista = d.campos.filter((c) => c.n !== null || (c.bits == null && c.tipo.k === 'struct'));
    const i = lista.findIndex((c) => c.n === nombre);
    if (i >= 0) return { pos: i };
    // campo dentro de una estructura anónima
    for (let k = 0; k < lista.length; k++) {
      const c = lista[k];
      if (c.n === null && c.tipo.k === 'struct' && this.campo(c.tipo, nombre)) return { pos: k, dentro: nombre };
    }
    falla(`campo ${nombre} no existe en ${t.n}`);
  }

  // Recorre un inicializador y llama a hoja(off, sub, valor) por cada escalar
  recorrerInit(t, init, cb, off = 0) {
    if (init.k === 'init') return this.lista(t, init.items, cb, off);
    if (init.k === 'str' && t.k === 'arr') return cb.cadena(off, t, init.v);
    if (init.k === 'literal' && (t.k === 'struct' || t.k === 'arr') && init.init) return this.recorrerInit(t, init.init, cb, off);
    return cb.hoja(off, { tipo: t, bits: null }, init);
  }

  lista(t, items, cb, off) {
    if (t.k !== 'arr' && t.k !== 'struct') { if (items.length) this.elemento({ tipo: t, bits: null }, items[0].valor, cb, off); return; }
    const cur = { items, i: 0, aplicado: false };
    let pos = 0;
    while (cur.i < items.length) {
      const it = items[cur.i];
      if (it.desig.length && !cur.aplicado) {
        const d = it.desig[0];
        let resto = it.desig.slice(1);
        if (d.campo != null) {
          const p = this.posCampo(t, d.campo);
          pos = p.pos;
          if (p.dentro) resto = [{ campo: p.dentro }, ...resto];
        } else {
          pos = this.cteNum(d.indice);
          if (d.hasta) {
            const hasta = this.cteNum(d.hasta);
            for (let k = pos; k <= hasta; k++) {
              const s = this.subobjeto(t, k);
              if (resto.length) this.designado(s, resto, it.valor, cb, off + s.off);
              else this.elemento(s, it.valor, cb, off + s.off);
            }
            cur.i++;
            pos = hasta + 1;
            continue;
          }
        }
        if (resto.length) {
          const s = this.subobjetoU(t, pos);
          this.designado(s, resto, it.valor, cb, off + s.off);
          cur.i++;
          pos++;
          continue;
        }
        cur.aplicado = true;
      }
      const s = this.subobjetoU(t, pos);
      if (!s) { cur.i++; cur.aplicado = false; continue; } // sobran valores
      const v = it.valor;
      if (s.bits != null || esEscalar(s.tipo) || s.tipo.k === 'fn' || v.k === 'init' || (v.k === 'str' && s.tipo.k === 'arr')) {
        this.elemento(s, v, cb, off + s.off);
        cur.i++;
        cur.aplicado = false;
      } else if (v.k !== 'init' && this.esValorAgregado(v, s.tipo)) {
        this.elemento(s, v, cb, off + s.off);
        cur.i++;
        cur.aplicado = false;
      } else this.elidir(s.tipo, cur, cb, off + s.off);
      pos++;
    }
  }

  subobjetoU(t, pos) {
    this.unionDesignada = true;
    try { return this.subobjeto(t, pos); } finally { this.unionDesignada = false; }
  }

  // ¿la expresión es un agregado completo (p. ej. una estructura copiada)?
  esValorAgregado(v, t) {
    if (v.k === 'literal') return true;
    if (t.k !== 'struct' || !this.fx) return false;
    try { return this.tipoDe(v).k === 'struct'; } catch { return false; }
  }

  designado(s, desig, valor, cb, off) {
    const [d, ...resto] = desig;
    const t = s.tipo;
    let sub;
    if (d.campo != null) {
      const p = this.posCampo(t, d.campo);
      sub = this.subobjetoU(t, p.pos);
      if (p.dentro) return this.designado(sub, [{ campo: p.dentro }, ...resto], valor, cb, off + sub.off);
    } else sub = this.subobjetoU(t, this.cteNum(d.indice));
    if (resto.length) return this.designado(sub, resto, valor, cb, off + sub.off);
    return this.elemento(sub, valor, cb, off + sub.off);
  }

  elidir(t, cur, cb, off) {
    let pos = 0;
    for (;;) {
      if (cur.i >= cur.items.length) return;
      const it = cur.items[cur.i];
      if (it.desig.length && !cur.aplicado) return;
      const s = this.subobjeto(t, pos);
      if (!s) return;
      const v = it.valor;
      if (s.bits != null || esEscalar(s.tipo) || v.k === 'init' || (v.k === 'str' && s.tipo.k === 'arr')) {
        this.elemento(s, v, cb, off + s.off);
        cur.i++;
        cur.aplicado = false;
      } else this.elidir(s.tipo, cur, cb, off + s.off);
      pos++;
    }
  }

  elemento(s, valor, cb, off) {
    if (s.bits != null) return cb.hoja(off, s, valor);
    if (s.tipo.k === 'arr' || s.tipo.k === 'struct') return this.recorrerInit(s.tipo, valor, cb, off);
    if (valor.k === 'init') { if (valor.items.length) return this.elemento(s, valor.items[0].valor, cb, off); return; }
    return cb.hoja(off, s, valor);
  }

  // Número de elementos de un arreglo sin tamaño, según su inicializador
  contar(t, init) {
    if (init.k === 'str') return Buffer.from(init.v, 'latin1').length + 1;
    let max = 0;
    const tam = this.tam(t.a) || 1;
    this.recorrerInit({ ...t, n: null }, init, {
      hoja: (off, sub) => { max = Math.max(max, off + Math.max(1, sub.bits != null ? sub.unidad : this.tam(sub.tipo))); },
      cadena: (off, sub, texto) => { max = Math.max(max, off + texto.length + 1); },
    });
    return Math.ceil(max / tam);
  }

  // ------------------------------------------------------------------ datos globales
  dato(s) {
    this.fx = null;
    const { g } = s.def;
    let t = s.tipo;
    if (t.k === 'arr' && t.n == null && g.init) { t = { ...t, n: this.contar(t, g.init) }; s.tipo = t; }
    const img = new Imagen();
    img.asegurar(this.tam(t));
    if (g.init) {
      this.recorrerInit(t, g.init, {
        hoja: (off, sub, valor) => {
          if (sub.bits != null) { img.bits(off, sub.unidad, sub.bit, sub.bits, this.cteNum(valor)); return; }
          const r = this.cte(valor);
          if (r.sym != null) {
            if (this.tam(sub.tipo) !== 4) falla('dirección en un campo que no es de 32 bits');
            img.reubicar.push({ off, clave: r.sym, add: r.add });
            return;
          }
          if (sub.tipo.k === 'float') { const dv = new DataView(new ArrayBuffer(4)); dv.setFloat32(0, r.v, true); img.escribir(off, 4, dv.getUint32(0, true)); return; }
          if (sub.tipo.k === 'struct') falla('estructura inicializada con una expresión');
          img.escribir(off, this.tam(sub.tipo), normNum(r.v, sub.tipo));
        },
        cadena: (off, sub, texto) => {
          const b = Buffer.from(texto, 'latin1');
          for (let i = 0; i < b.length && (sub.n == null || i < sub.n); i++) img.escribir(off + i, 1, b[i]);
        },
      });
    }
    img.asegurar(this.tam(t));
    s.img = img;
  }

  // Valor constante (para datos): { v } o { sym, add, apunta }
  cte(e) {
    switch (e.k) {
      case 'num': return { v: e.v };
      case 'paren': return this.cte(e.e);
      case 'str': return { sym: this.cadena(e.v), add: 0, apunta: U8 };
      case 'id': {
        const s = this.simboloVisible(e.v);
        if (!s) falla(`no conozco ${e.v}`);
        if (s.clase === 'fn') return { sym: s.clave, add: 0, apunta: s.tipo };
        if (s.tipo.k === 'arr') return { sym: s.clave, add: 0, apunta: s.tipo.a };
        falla(`${e.v} no es constante`);
      }
      // falls through
      case 'un': {
        if (e.op === '&') return this.dirCte(e.a);
        if (e.op === '*') falla('lectura de memoria: no es constante'); // p. ej. REG_VCOUNT
        const a = this.cte(e.a);
        if (a.v == null) falla('operación con dirección');
        return { v: e.op === '-' ? -a.v : e.op === '~' ? ~a.v : e.op === '!' ? +!a.v : a.v };
      }
      case 'cast': {
        const r = this.cte(e.a);
        if (r.sym != null) return { ...r, apunta: e.tipo.k === 'ptr' ? e.tipo.a : r.apunta };
        if (e.tipo.k === 'ptr') return { v: r.v >>> 0, t: e.tipo };
        return { v: e.tipo.k === 'int' ? normNum(r.v, e.tipo) : r.v };
      }
      case 'bin': {
        const a = this.cte(e.a), b = this.cte(e.b);
        if (a.sym != null || b.sym != null) {
          if (a.sym != null && b.v != null && (e.op === '+' || e.op === '-')) return { ...a, add: a.add + (e.op === '+' ? 1 : -1) * b.v * Math.max(1, this.tam(a.apunta)) };
          if (b.sym != null && a.v != null && e.op === '+') return { ...b, add: b.add + a.v * Math.max(1, this.tam(b.apunta)) };
          falla('aritmética con direcciones');
        }
        return { v: operarNum(e.op, a.v, b.v) };
      }
      case 'cond': { const c = this.cte(e.c); return (c.sym != null || c.v) ? this.cte(e.a) : this.cte(e.b); }
      case 'sizeof': return { v: this.tamSizeof(e) };
      case 'literal': {
        const clave = `$literal${this.literales++}`;
        let t = e.tipo;
        if (t.k === 'arr' && t.n == null) t = { ...t, n: this.contar(t, e.init) };
        const sim = { clave, clase: 'dato', nombre: clave, tipo: t, def: { u: this.u, g: { tipo: t, init: e.init } }, u: this.u, constante: true };
        this.simbolos.set(clave, sim);
        this.cola.push(sim);
        return { sym: clave, add: 0, apunta: t.k === 'arr' ? t.a : t };
      }
    }
    falla(`expresión no constante (${e.k})`);
  }

  dirCte(e) {
    switch (e.k) {
      case 'paren': return this.dirCte(e.e);
      case 'id': {
        const s = this.simboloVisible(e.v);
        if (!s) falla(`no conozco ${e.v}`);
        return { sym: s.clave, add: 0, apunta: s.tipo, obj: s.tipo };
      }
      case 'indice': {
        const b = this.cte(e.a);
        const i = this.cteNum(e.i);
        const tam = Math.max(1, this.tam(b.apunta));
        if (b.sym == null) return { v: b.v + i * tam, obj: b.apunta };
        return { sym: b.sym, add: b.add + i * tam, apunta: b.apunta, obj: b.apunta };
      }
      case 'campo': {
        let base, ts;
        if (e.flecha) { base = this.cte(e.a); ts = base.t?.k === 'ptr' ? base.t.a : base.apunta; } else { base = this.dirCte(e.a); ts = base.obj; }
        const c = this.campo(ts, e.n);
        if (!c) falla(`campo ${e.n}`);
        if (base.sym == null) return { v: (base.v ?? 0) + c.off, obj: c.tipo };
        return { sym: base.sym, add: base.add + c.off, apunta: c.tipo, obj: c.tipo };
      }
      case 'un': if (e.op === '*') { const r = this.cte(e.a); return { ...r, obj: r.apunta }; } break;
      case 'literal': return this.cte(e);
    }
    falla(`no se puede tomar la dirección de ${e.k}`);
  }

  cteNum(e) {
    if (this.fx) {
      // dentro de una función también vale la constante de enumeraciones y sizeof
      const r = this.cte(e);
      if (r.v == null) falla('se esperaba un número constante');
      return r.v;
    }
    const r = this.cte(e);
    if (r.v == null) falla('se esperaba un número constante');
    return r.v;
  }

  tamSizeof(e) {
    if (e.tipo) return this.tam(e.tipo);
    return this.tam(this.tipoDe(e.e, true));
  }

  // tipo de una expresión sin generar efectos en el resultado
  tipoDe(e) {
    const guardado = this.fx ? { temps: this.fx.temps } : null;
    try {
      if (!this.fx) {
        // fuera de funciones: solo identificadores y accesos simples
        if (e.k === 'paren') return this.tipoDe(e.e);
        if (e.k === 'id') { const s = this.simboloVisible(e.v); if (!s) falla(`no conozco ${e.v}`); return s.tipo; }
        if (e.k === 'indice') { const t = this.tipoDe(e.a); return t.a; }
        if (e.k === 'campo') { let t = this.tipoDe(e.a); if (e.flecha) t = t.a; return this.campo(t, e.n).tipo; }
        if (e.k === 'un' && e.op === '*') return this.tipoDe(e.a).a;
        falla(`sizeof de ${e.k} fuera de función`);
      }
      // sin decaer: sizeof(arreglo) es el tamaño del arreglo entero, no el de un puntero
      return this.exCrudo(e, false, true).t;
    } finally { if (guardado) this.fx.temps = guardado.temps; }
  }

  simboloVisible(nombre) {
    if (this.fx) {
      const l = this.buscarLocal(nombre);
      if (l?.k === 'glob') return l.sim;
    }
    return this.simbolo(nombre, this.u);
  }

  // ------------------------------------------------------------------ expresiones
  // Valor: { js, t, n (ya ajustado al tipo), b (es booleano de JS) }
  leer(dir, t) {
    if (t.k === 'int') {
      if (t.bits === 64) falla('enteros de 64 bits en memoria');
      return `${LEE[t.bits][t.con ? 1 : 0]}(${dir})`;
    }
    if (t.k === 'ptr' || t.k === 'fn') return `$r32(${dir})`;
    if (t.k === 'float') return `$rf(${dir})`;
    falla(`no se puede leer un ${t.k}`);
  }
  escribe(t) {
    if (t.k === 'int') { if (t.bits === 64) falla('enteros de 64 bits en memoria'); return ESCRIBE[t.bits][t.con ? 1 : 0]; }
    if (t.k === 'ptr' || t.k === 'fn') return '$w32';
    if (t.k === 'float') return '$wf';
    falla(`no se puede escribir un ${t.k}`);
  }

  conv(v, t) {
    if (t.k === 'void') return v.js;
    if (t.k === 'struct' || t.k === 'arr') return v.js;
    if (t.k === 'float') return v.b ? `(+${v.js})` : v.js;
    if (v.b) return `(+${v.js})`;
    let js = v.js, n = v.n;
    if (v.t.k === 'float') { js = `Math.trunc(${js})`; n = false; }
    if (n && cabe(v.t, t)) return js;
    return norm(js, t);
  }

  decaer(v) {
    if (v.t.k === 'arr') return { js: v.js, t: ptr(v.t.a), n: true };
    if (v.t.k === 'fn') return { js: v.js, t: ptr(v.t), n: true };
    return v;
  }

  ex(e, sinValor = false, soloTipo = false) {
    return this.decaer(this.exCrudo(e, sinValor, soloTipo));
  }

  exCrudo(e, sinValor = false) {
    switch (e.k) {
      case 'num': {
        const grande = e.v > 0x7FFFFFFF;
        const lit = /^[0-9.]/.test(e.txt ?? '') ? e.txt : '';
        const sinSigno = /[uU][lL]*$/.test(lit) || (grande && /^0/.test(lit));
        const t = e.v > 0xFFFFFFFF ? S64 : sinSigno || grande ? U32 : S32;
        return { js: e.v < 0 ? `(${e.v})` : String(e.v), t, n: true };
      }
      case 'str': return { js: `@@${this.cadena(e.v)}@@`, t: { k: 'arr', a: U8, n: e.v.length + 1 }, n: true };
      case 'paren': { const v = this.exCrudo(e.e, sinValor); return { ...v, js: /^[\w$@.:#]+$/.test(v.js) ? v.js : `(${v.js})` }; }
      case 'id': return this.cargar(this.lv(e));
      case 'indice': case 'campo': return this.cargar(this.lv(e));
      case 'un': return this.unaria(e);
      case 'bin':
        if (e.op === '&&' || e.op === '||') return { js: `(${this.cond(e)} ? 1 : 0)`, t: S32, n: true };
        return this.binaria(e.op, this.ex(e.a), this.ex(e.b), e);
      case 'asig': return this.asignacion(e);
      case 'pre': case 'post': return this.incremento(e, e.k === 'post', sinValor);
      case 'cond': {
        const a = this.ex(e.a), b = this.ex(e.b);
        let t;
        if (esArit(a.t) && esArit(b.t)) t = comun(a.t, b.t);
        else if (a.t.k === 'ptr') t = a.t;
        else if (b.t.k === 'ptr') t = b.t;
        else t = a.t;
        if (t.k === 'void' || t.k === 'struct') return { js: `(${this.cond(e.c)} ? ${a.js} : ${b.js})`, t, n: true };
        return { js: `(${this.cond(e.c)} ? ${this.conv(a, t)} : ${this.conv(b, t)})`, t, n: true };
      }
      case 'coma': {
        const vs = e.lista.map((x, i) => this.ex(x, i < e.lista.length - 1 || sinValor));
        return { ...vs.at(-1), js: `(${vs.map((v) => v.js).join(', ')})` };
      }
      case 'llamada': return this.llamada(e);
      case 'cast': {
        const v = this.ex(e.a, e.tipo.k === 'void');
        if (e.tipo.k === 'void') return { js: v.js, t: VOID, n: true };
        if (e.tipo.k === 'struct') falla('conversión a estructura');
        return { js: this.conv(v, e.tipo), t: e.tipo, n: true };
      }
      case 'sizeof': return { js: String(this.tamSizeof(e)), t: U32, n: true };
      case 'literal': {
        let t = e.tipo;
        if (t.k === 'arr' && t.n == null) t = { ...t, n: this.contar(t, e.init) };
        const off = this.reservar(t);
        const dir = `($fp + ${off})`;
        if (t.k !== 'arr' && t.k !== 'struct') {
          const tmp = this.iniciarMemoria(dir, t, e.init.items?.[0]?.valor ?? e.init, '').trim().replace(/;$/, '');
          return { js: `(${tmp}, ${this.leer(dir, t)})`, t, n: true };
        }
        const sentencias = this.iniciarMemoria(dir, t, e.init, '').trim().split('\n').map((l) => l.replace(/;$/, ''));
        return { js: `(${[...sentencias, dir].join(', ')})`, t, n: true };
      }
      case 'bloqueExpr': {
        this.fx.ambitos.push(new Map());
        const lista = e.b.cuerpo;
        const ultima = lista.at(-1);
        let cuerpo = this.sentencias(lista.slice(0, -1), '');
        let ret = { js: 'undefined', t: VOID };
        if (ultima?.k === 'expr') ret = this.ex(ultima.e);
        else if (ultima) cuerpo += this.sentencia(ultima, '');
        this.fx.ambitos.pop();
        return { js: `(() => { ${cuerpo.replace(/\n/g, ' ')} return ${ret.js}; })()`, t: ret.t, n: true };
      }
    }
    falla(`expresión desconocida ${e.k}`);
  }

  cond(e) {
    if (e.k === 'paren') return this.cond(e.e);
    if (e.k === 'bin' && (e.op === '&&' || e.op === '||')) return `(${this.cond(e.a)} ${e.op} ${this.cond(e.b)})`;
    if (e.k === 'un' && e.op === '!') return `!${this.cond(e.a)}`;
    const v = this.ex(e);
    if (v.t.k === 'struct' || v.t.k === 'void') falla('condición con estructura');
    return v.js;
  }

  // ---- valores-l: { k: 'var', js, t } | { k: 'mem', a, t, bf? }
  lv(e) {
    switch (e.k) {
      case 'paren': return this.lv(e.e);
      case 'id': {
        const l = this.buscarLocal(e.v);
        if (l) {
          if (l.k === 'var') return { k: 'var', js: l.js, t: l.t };
          if (l.k === 'mem') return { k: 'mem', a: `($fp + ${l.off})`, t: l.t };
          return { k: 'mem', a: `@@${l.sim.clave}@@`, t: l.sim.tipo };
        }
        const s = this.simbolo(e.v, this.u);
        if (!s) {
          if (e.v === '_Static_assert') return { k: 'fn', js: null, t: { k: 'fn', ret: VOID, params: [] }, especial: 'nada' };
          this.sinDefinir.set(e.v, (this.sinDefinir.get(e.v) || 0) + 1);
          falla(`no conozco "${e.v}"`);
        }
        if (s.clase === 'fn') { this.fx?.punteros.add(s.clave); return { k: 'fn', js: `@@${s.clave}@@`, t: s.tipo, sim: s }; }
        this.fx?.refs.add(s.clave);
        return { k: 'mem', a: `@@${s.clave}@@`, t: s.tipo };
      }
      case 'un': {
        if (e.op !== '*') break;
        const p = this.ex(e.a);
        if (p.t.k !== 'ptr') falla('desreferencia de algo que no es puntero');
        if (p.t.a.k === 'fn') return { k: 'fn', js: p.js, t: p.t.a };
        return { k: 'mem', a: p.js, t: p.t.a };
      }
      case 'indice': {
        let b = this.ex(e.a), i = this.ex(e.i);
        if (b.t.k !== 'ptr') [b, i] = [i, b];
        if (b.t.k !== 'ptr') falla('índice sobre algo que no es arreglo');
        return { k: 'mem', a: this.sumarPtr(b, i, 1).js, t: b.t.a };
      }
      case 'campo': {
        let dir, ts;
        if (e.flecha) {
          const p = this.ex(e.a);
          if (p.t.k !== 'ptr') falla(`-> sobre algo que no es puntero (${e.n})`);
          dir = p.js; ts = p.t.a;
        } else {
          const l = this.lv(e.a);
          if (l.k !== 'mem') falla(`.${e.n} sobre algo que no está en memoria`);
          dir = l.a; ts = l.t;
        }
        const c = this.campo(ts, e.n);
        if (!c) falla(`campo ${e.n} no existe`);
        const a = c.off ? `(${dir} + ${c.off})` : dir;
        return { k: 'mem', a, t: c.tipo, bf: c.bits != null ? { unidad: c.unidad, bit: c.bit, bits: c.bits } : null };
      }
      case 'literal': {
        const v = this.exCrudo(e);
        return { k: 'mem', a: v.js, t: v.t };
      }
      case 'cast': return this.lv(e.a); // extensión de GCC: (tipo)x = ...
    }
    falla(`no es un valor asignable (${e.k})`);
  }

  cargar(l) {
    if (l.k === 'var') return { js: l.js, t: l.t, n: true };
    if (l.k === 'fn') return { js: l.js, t: l.t, n: true, fn: l };
    if (l.t.k === 'arr') return { js: l.a, t: l.t, n: true };
    if (l.t.k === 'struct') return { js: l.a, t: l.t, n: true };
    if (l.bf) {
      const { unidad, bit, bits } = l.bf;
      const lee = LEE[unidad * 8][0];
      // GCC promueve a int un campo de bits más angosto que int (aunque sea u32): `y - 1 < targetY` es con signo
      const t = l.t.k === 'int' && bits < 32 ? S32 : l.t;
      if (l.t.k === 'int' && l.t.con) return { js: `(${lee}(${l.a}) << ${32 - bit - bits} >> ${32 - bits})`, t, n: true };
      return { js: `((${lee}(${l.a}) >>> ${bit}) & ${2 ** bits - 1})`, t, n: true };
    }
    return { js: this.leer(l.a, l.t), t: l.t, n: true };
  }

  guardar(l, v) {
    if (l.k === 'var') return { js: `(${l.js} = ${this.conv(v, l.t)})`, t: l.t, n: true };
    if (l.k !== 'mem') falla('asignación a algo que no es memoria');
    if (l.t.k === 'struct' || l.t.k === 'arr') return { js: `$copiar(${l.a}, ${v.js}, ${this.tam(l.t)})`, t: l.t, n: true };
    if (l.bf) {
      const { unidad, bit, bits } = l.bf;
      const con = l.t.k === 'int' && l.t.con;
      return { js: `$wb(${l.a}, ${unidad}, ${bit}, ${bits}, ${this.conv(v, S32)}, ${con ? 1 : 0})`, t: l.t, n: true };
    }
    const js = v.b ? `(+${v.js})` : v.t.k === 'float' && l.t.k !== 'float' ? `Math.trunc(${v.js})` : v.js;
    return { js: `${this.escribe(l.t)}(${l.a}, ${js})`, t: l.t, n: true };
  }

  // fija la dirección de un valor-l en un temporal (para leer y escribir la misma)
  fijar(l) {
    if (l.k !== 'mem' || /^[\w$@:.#]+$/.test(l.a) || /^\(\$fp \+ \d+\)$/.test(l.a)) return { l, pre: '' };
    const t = this.temp();
    return { l: { ...l, a: t }, pre: `${t} = ${l.a}, ` };
  }

  sumarPtr(p, i, signo) {
    const tam = Math.max(1, this.tam(p.t.a));
    if (/^\d+$/.test(i.js)) {
      const d = Number(i.js) * tam * signo;
      return { js: d === 0 ? p.js : `((${p.js} + ${d}) >>> 0)`, t: p.t, n: true };
    }
    const idx = this.conv(i, i.t.k === 'int' && !i.t.con && i.t.bits === 32 ? U32 : S32);
    const prod = tam === 1 ? idx : `${idx} * ${tam}`;
    return { js: `((${p.js} ${signo > 0 ? '+' : '-'} ${prod}) >>> 0)`, t: p.t, n: true };
  }

  binaria(op, a, b) {
    if (a.t.k === 'void' || b.t.k === 'void') falla('operación con void');
    switch (op) {
      case '&&': case '||': falla('&& sin condición');
      // falls through
      case '+':
        if (a.t.k === 'ptr' && esInt(b.t)) return this.sumarPtr(a, b, 1);
        if (b.t.k === 'ptr' && esInt(a.t)) return this.sumarPtr(b, a, 1);
        break;
      case '-':
        if (a.t.k === 'ptr' && esInt(b.t)) return this.sumarPtr(a, b, -1);
        if (a.t.k === 'ptr' && b.t.k === 'ptr') return { js: `(((${a.js} - ${b.js}) / ${Math.max(1, this.tam(a.t.a))}) | 0)`, t: S32, n: true };
        break;
      case '<': case '>': case '<=': case '>=': case '==': case '!=': {
        const t = comun(a.t, b.t);
        const o = op === '==' ? '===' : op === '!=' ? '!==' : op;
        return { js: `(${this.conv(a, t)} ${o} ${this.conv(b, t)})`, t: S32, n: true, b: true };
      }
      case '<<': case '>>': {
        const t = promover(a.t);
        const A = this.conv(a, t), B = this.conv(b, S32);
        if (t.k !== 'int') falla('desplazamiento de algo que no es entero');
        if (t.bits === 64) return { js: op === '<<' ? `(${A} * 2 ** ${B})` : `Math.floor(${A} / 2 ** ${B})`, t, n: true };
        if (op === '<<') return t.con ? { js: `(${A} << ${B})`, t, n: true } : { js: `((${A} << ${B}) >>> 0)`, t, n: true };
        return t.con ? { js: `(${A} >> ${B})`, t, n: true } : { js: `(${A} >>> ${B})`, t, n: true };
      }
    }
    const t = comun(a.t, b.t);
    const A = this.conv(a, t), B = this.conv(b, t);
    if (t.k === 'float') {
      if (!'+-*/'.includes(op)) falla(`operación ${op} con decimales`);
      return { js: `(${A} ${op} ${B})`, t, n: true };
    }
    if (t.bits === 64) {
      const js = op === '/' ? `Math.trunc(${A} / ${B})` : `(${A} ${op} ${B})`;
      return { js, t, n: true };
    }
    const s = t.con;
    switch (op) {
      case '+': case '-': return { js: s ? `((${A} ${op} ${B}) | 0)` : `((${A} ${op} ${B}) >>> 0)`, t, n: true };
      case '*': return { js: s ? `Math.imul(${A}, ${B})` : `(Math.imul(${A}, ${B}) >>> 0)`, t, n: true };
      case '/': return { js: s ? `((${A} / ${B}) | 0)` : `((${A} / ${B}) >>> 0)`, t, n: true };
      case '%': return { js: s ? `((${A} % ${B}) | 0)` : `((${A} % ${B}) >>> 0)`, t, n: true };
      case '&': case '|': case '^': return { js: s ? `(${A} ${op} ${B})` : `((${A} ${op} ${B}) >>> 0)`, t, n: true };
    }
    falla(`operador ${op}`);
  }

  unaria(e) {
    switch (e.op) {
      case '&': return this.direccion(e.a);
      case '*': return this.cargar(this.lv(e));
      case '!': return { js: `!${this.cond(e.a)}`, t: S32, n: true, b: true };
    }
    const a = this.ex(e.a);
    const t = promover(a.t);
    const A = this.conv(a, t);
    if (t.k === 'float') return { js: e.op === '-' ? `(-${A})` : A, t, n: true };
    if (t.k !== 'int') falla(`operador ${e.op} sobre ${t.k}`);
    switch (e.op) {
      case '+': return { js: A, t, n: true };
      case '-': return t.bits === 64 ? { js: `(-${A})`, t, n: true } : { js: t.con ? `((-${A}) | 0)` : `((-${A}) >>> 0)`, t, n: true };
      case '~': return { js: t.con ? `(~${A})` : `((~${A}) >>> 0)`, t, n: true };
    }
    falla(`operador ${e.op}`);
  }

  direccion(e) {
    const l = this.lv(e);
    if (l.k === 'fn') return { js: l.js, t: ptr(l.t), n: true };
    if (l.k !== 'mem') falla('dirección de algo que no está en memoria');
    if (l.bf) falla('dirección de un campo de bits');
    return { js: l.a, t: ptr(l.t), n: true };
  }

  asignacion(e) {
    const l0 = this.lv(e.a);
    if (e.op === '=') return this.guardar(l0, this.ex(e.b));
    const { l, pre } = this.fijar(l0);
    const actual = this.cargar(l);
    const op = e.op.slice(0, -1);
    const r = this.binaria(op, actual, this.ex(e.b));
    const g = this.guardar(l, r);
    return { ...g, js: pre ? `(${pre}${g.js})` : g.js };
  }

  incremento(e, post, sinValor) {
    const l0 = this.lv(e.a);
    const { l, pre } = this.fijar(l0);
    const actual = this.cargar(l);
    const uno = { js: '1', t: S32, n: true };
    const nuevo = this.binaria(e.op === '++' ? '+' : '-', actual, uno);
    if (!post || sinValor) {
      const g = this.guardar(l, nuevo);
      return { ...g, js: pre ? `(${pre}${g.js})` : g.js };
    }
    const t = this.temp();
    const g = this.guardar(l, this.binaria(e.op === '++' ? '+' : '-', { js: t, t: actual.t, n: true }, uno));
    return { js: `(${pre}${t} = ${actual.js}, ${g.js}, ${t})`, t: actual.t, n: true };
  }

  llamada(e) {
    let f = e.f;
    while (f.k === 'paren') f = f.e;
    let tipo, llamar;
    if (f.k === 'id' && !this.buscarLocal(f.v)) {
      const s = this.simbolo(f.v, this.u);
      if (!s && f.v === '_Static_assert') return { js: 'void 0', t: VOID, n: true };
      if (!s) {
        // función sin declarar (de la biblioteca de C o de GCC)
        this.sinDefinir.set(f.v, (this.sinDefinir.get(f.v) || 0) + 1);
        const args = e.args.map((a) => { const v = this.ex(a); return v.b ? `(+${v.js})` : v.js; });
        return { js: `$G.${f.v}(${args.join(', ')})`, t: S32, n: false };
      }
      if (s.clase === 'fn') {
        tipo = s.tipo;
        llamar = s.pegamento ? `$G.${s.nombre}` : s.js;
        var claveLlamada = s.clave;
      }
    }
    if (!llamar) {
      const v = this.ex(f.k === 'un' && f.op === '*' ? f.a : f);
      tipo = v.t.k === 'ptr' ? v.t.a : v.t;
      if (tipo.k !== 'fn') falla('llamada a algo que no es función');
      llamar = `$F(${v.js})`;
    }
    const args = e.args.map((a, i) => {
      const pt = tipo.params?.[i];
      const v = this.ex(a);
      if (!pt) return v.b ? `(+${v.js})` : v.js;
      return this.conv(v, pt.k === 'arr' ? ptr(pt.a) : pt);
    });
    if (claveLlamada) this.fx.llamadas.add(claveLlamada); // después de los argumentos, como en el código compilado
    if (tipo.ret.k === 'struct') falla('funciones que devuelven estructuras');
    return { js: `${llamar}(${args.join(', ')})`, t: tipo.ret, n: !llamar.startsWith('$G.') };
  }

  // ------------------------------------------------------------------ acomodo final
  // Asigna direcciones y devuelve el módulo de JavaScript
  enlazar({ baseConst = 0x0B000000, baseRam = 0x02000100, baseFn = 0x0C000001, limiteRam = 0x0203FF00 } = {}) {
    const dirs = new Map();
    let pc = baseConst, pr = baseRam, pf = baseFn;
    const tramosConst = [], tramosRam = [];
    const faltanRom = [];
    const pegamento = [];
    const alinear = (p, a) => Math.ceil(p / a) * a;
    for (const s of this.simbolos.values()) {
      if (s.clase === 'fn') {
        const fija = this.dir.get(s.clave);
        if (fija != null) dirs.set(s.clave, fija);
        else { dirs.set(s.clave, pf); pf += 4; }
        if (s.pegamento) pegamento.push(s);
        continue;
      }
      if (s.fija != null) { dirs.set(s.clave, s.fija); continue; }
      this.u = s.u ?? this.unidades[0];
      let tam;
      try { tam = s.img ? Math.max(s.img.n, this.tam(s.tipo)) : this.tam(s.tipo); } catch { tam = 4; }
      let alin = 4;
      try { alin = Math.max(1, Math.min(4, this.u.an.alineacion(s.tipo))); } catch { /* */ }
      // GCC para ARM alinea a 4 los arreglos globales (y gHeap se declara ALIGNED(4)): el montón lee de a 32 bits
      if (s.tipo?.k === 'arr' && tam >= 4) alin = 4;
      if (!s.img && !s.def) {
        // sin definición en el código traducido
        if (s.constante) faltanRom.push(s);
        if (!tam) tam = 0x800; // tamaño desconocido (gráficos de la ROM sin ubicar): se deja un bloque vacío
      }
      if (s.constante || !s.def) {
        if (s.constante) {
          pc = alinear(pc, alin);
          dirs.set(s.clave, pc);
          if (s.img) tramosConst.push({ s, dir: pc });
          pc += Math.max(tam, 1);
          continue;
        }
      }
      pr = alinear(pr, alin);
      dirs.set(s.clave, pr);
      if (s.img) tramosRam.push({ s, dir: pr });
      pr += Math.max(tam, 1);
    }
    if (pr > limiteRam) this.avisar(`la RAM traducida se pasa: 0x${pr.toString(16)}`);
    // imágenes con reubicaciones resueltas
    const imagen = (tramos, base, fin) => {
      const b = new Uint8Array(Math.max(0, fin - base));
      for (const { s, dir } of tramos) {
        b.set(s.img.b.subarray(0, s.img.n), dir - base);
        for (const r of s.img.reubicar) {
          const d = dirs.get(r.clave);
          if (d == null) { this.errores.push(`reubicación a ${r.clave} sin dirección`); continue; }
          const v = (d + r.add) >>> 0;
          const o = dir - base + r.off;
          b[o] = v & 255; b[o + 1] = (v >>> 8) & 255; b[o + 2] = (v >>> 16) & 255; b[o + 3] = v >>> 24;
        }
      }
      return b;
    };
    const constantes = imagen(tramosConst, baseConst, pc);
    const ram = imagen(tramosRam, baseRam, pr);
    const hex = (n) => `0x${(n >>> 0).toString(16).toUpperCase()}`;
    const sustituir = (txt) => txt.replace(/@@([^@]+)@@/g, (_, k) => {
      const d = dirs.get(k);
      if (d == null) { this.errores.push(`sin dirección: ${k}`); return '0'; }
      return hex(d);
    });
    const funciones = this.funcionesJs.map(sustituir);
    const tabla = [];
    const exportar = [];
    for (const s of this.simbolos.values()) {
      if (s.clase !== 'fn') continue;
      const d = dirs.get(s.clave);
      if (s.pegamento) tabla.push(`[${hex(d)}, (...a) => $G.${s.nombre}(...a)]`);
      else { tabla.push(`[${hex(d)}, ${s.js}]`); exportar.push(s.clave.includes(':') ? `${JSON.stringify(s.clave)}: ${s.js}` : s.js === s.nombre ? s.js : `${s.nombre}: ${s.js}`); }
      for (const otra of this.alias.get(s.clave) ?? []) if (otra !== d) tabla.push(`[${hex(otra)}, ${s.pegamento ? `(...a) => $G.${s.nombre}(...a)` : s.js}]`);
    }
    const simbolos = {};
    for (const s of this.simbolos.values()) if (!s.clave.startsWith('$')) simbolos[s.clave] = dirs.get(s.clave);
    return {
      codigo: `${funciones.join('\n\n')}\n`,
      tabla, exportar, constantes, ram, baseConst, baseRam, finRam: pr, simbolos, dirs,
      faltanRom: faltanRom.map((s) => s.clave), pegamento: pegamento.map((s) => s.nombre),
    };
  }
}

function operarNum(op, a, b) {
  switch (op) {
    case '+': return a + b; case '-': return a - b; case '*': return a * b;
    case '/': return Math.trunc(a / b); case '%': return a % b;
    case '<<': return a * 2 ** b; case '>>': return Math.floor(a / 2 ** b);
    case '&': return Number(BigInt(Math.trunc(a)) & BigInt(Math.trunc(b)));
    case '|': return Number(BigInt(Math.trunc(a)) | BigInt(Math.trunc(b)));
    case '^': return Number(BigInt(Math.trunc(a)) ^ BigInt(Math.trunc(b)));
    case '<': return +(a < b); case '>': return +(a > b); case '<=': return +(a <= b); case '>=': return +(a >= b);
    case '==': return +(a === b); case '!=': return +(a !== b); case '&&': return +(a && b); case '||': return +(a || b);
  }
  falla(`operador constante ${op}`);
}
