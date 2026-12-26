// Analizador sintáctico de C (el subconjunto que usa pokeemerald-expansion) a un árbol.
// Tipos: { k: 'void' } | { k: 'int', n: 'u8'|'s16'|..., bits, con } | { k: 'ptr', a } | { k: 'arr', a, n }
//        | { k: 'struct', n, union } | { k: 'fn', ret, params: [tipo], va }
import { valorNumero, valorCaracter } from './lexico.mjs';

const ENTEROS = {
  u8: [8, false], u16: [16, false], u32: [32, false], u64: [64, false], s8: [8, true], s16: [16, true], s32: [32, true], s64: [64, true],
  vu8: [8, false], vu16: [16, false], vu32: [32, false], vs8: [8, true], vs16: [16, true], vs32: [32, true],
  bool8: [8, false], bool16: [16, false], bool32: [32, false], size_t: [32, false], uintptr_t: [32, false], intptr_t: [32, true],
  uint8_t: [8, false], uint16_t: [16, false], uint32_t: [32, false], int8_t: [8, true], int16_t: [16, true], int32_t: [32, true],
  uint64_t: [64, false], int64_t: [64, true],
};
export const int = (n, bits, con) => ({ k: 'int', n, bits, con });
export const VOID = { k: 'void' };
export const S32 = int('s32', 32, true);

const ESPECIFICADORES = new Set(['void', 'char', 'short', 'int', 'long', 'signed', 'unsigned', '_Bool', 'float', 'double', 'struct', 'union', 'enum']);
const CALIFICADORES = new Set(['const', 'volatile', 'static', 'extern', 'inline', '__inline', '__inline__', 'register', 'restrict', '__restrict', 'auto', '__extension__', 'typedef', '_Noreturn', '__volatile__', '__const']);

export class Analizador {
  constructor() {
    this.tipos = new Map(Object.entries(ENTEROS).map(([k, [b, c]]) => [k, int(k, b, c)]));
    this.tipos.set('f32', { k: 'float' });
    this.tipos.set('f64', { k: 'float' });
    this.structs = new Map(); // "struct X" / "union X" -> { campos: [{ n, tipo, bits }] }
    this.enums = new Map(); // constante -> valor
    this.globales = new Map(); // nombre -> { tipo, static, arch, init, extern }
    this.funciones = new Map(); // nombre -> { tipo, cuerpo, params, arch, static }
    this.errores = [];
    this.anonimo = 0;
  }

  analizar(fichas) {
    this.f = fichas;
    this.i = 0;
    while (this.i < this.f.length) {
      const inicio = this.i;
      try { this.externa(); } catch (e) {
        this.errores.push(`${this.f[inicio]?.arch}:${this.f[inicio]?.lin}: ${e.message}`);
        this.i = inicio;
        this.saltarDeclaracion();
      }
      if (this.i === inicio) this.i++;
    }
  }

  // ---------------------------------------------------------------- utilidades
  get p() { return this.f[this.i]; }
  ver(k = 0) { return this.f[this.i + k]; }
  es(v, k = 0) { const t = this.f[this.i + k]; return t && t.v === v && (t.t === 'p' || t.t === 'id'); }
  tomar(v) { if (this.es(v)) { this.i++; return true; } return false; }
  pedir(v) {
    if (!this.es(v)) throw new Error(`se esperaba "${v}" y hay "${this.p?.v}"`);
    this.i++;
  }
  ident() {
    const t = this.p;
    if (!t || t.t !== 'id') throw new Error(`se esperaba un nombre y hay "${t?.v}"`);
    this.i++;
    return t.v;
  }
  saltarDeclaracion() {
    let prof = 0;
    while (this.i < this.f.length) {
      const t = this.f[this.i++];
      if (t.t !== 'p') continue;
      if (t.v === '{' || t.v === '(' || t.v === '[') prof++;
      else if (t.v === '}' || t.v === ')' || t.v === ']') { prof--; if (prof <= 0 && t.v === '}' && !this.es(';') && !this.es(',') && prof === 0) return; }
      else if (t.v === ';' && prof <= 0) return;
    }
  }
  saltarParentesis() {
    this.pedir('(');
    let prof = 1;
    while (prof && this.i < this.f.length) {
      const t = this.f[this.i++];
      if (t.v === '(') prof++;
      else if (t.v === ')') prof--;
    }
  }
  // Se saltan los atributos; se recuerda si alguno era packed o aligned(n) (para la disposición de structs)
  atributos(r = {}) {
    for (;;) {
      if (this.es('__attribute__') || this.es('__attribute')) {
        this.i++;
        const ini = this.i;
        this.saltarParentesis();
        for (let k = ini; k < this.i; k++) {
          const v = this.f[k].v;
          if (v === 'packed' || v === '__packed__') r.packed = true;
          if ((v === 'aligned' || v === '__aligned__') && this.f[k + 1]?.v === '(' && this.f[k + 2]?.t === 'num') r.alin = Number(this.f[k + 2].v);
        }
        continue;
      }
      if (this.es('__asm__') || this.es('asm') || this.es('__asm')) { this.i++; while (this.es('volatile') || this.es('__volatile__')) this.i++; this.saltarParentesis(); continue; }
      if (this.es('__extension__')) { this.i++; continue; }
      return;
    }
  }
  esTipo(k = 0) {
    const t = this.ver(k);
    if (!t || t.t !== 'id') return false;
    return ESPECIFICADORES.has(t.v) || CALIFICADORES.has(t.v) || this.tipos.has(t.v) || t.v === '__attribute__' || t.v === 'typeof' || t.v === '__typeof__';
  }

  // ---------------------------------------------------------------- declaraciones
  externa() {
    this.atributos();
    if (this.tomar(';')) return;
    if (this.es('_Static_assert') || this.es('static_assert')) { this.i++; this.saltarParentesis(); this.tomar(';'); return; }
    if (this.es('asm') || this.es('__asm__')) { this.atributos(); this.tomar(';'); return; }
    const espec = this.especificadores();
    if (this.tomar(';')) return; // solo struct/enum
    for (;;) {
      const { nombre, tipo, params } = this.declarador(espec.tipo);
      this.atributos();
      if (espec.typedef) { if (nombre) this.tipos.set(nombre, tipo); }
      else if (tipo.k === 'fn' && this.es('{')) {
        const cuerpo = this.bloque(params);
        const previo = this.funciones.get(nombre);
        if (!previo?.cuerpo) this.funciones.set(nombre, { nombre, tipo, params, cuerpo, static: espec.static || Boolean(previo?.static), arch: this.f[this.i - 1]?.arch });
        return;
      } else if (tipo.k === 'fn') {
        if (!this.funciones.has(nombre)) this.funciones.set(nombre, { nombre, tipo, params, cuerpo: null, static: espec.static });
      } else if (nombre) {
        let init = null;
        if (this.tomar('=')) init = this.inicializador();
        let tipoG = tipo;
        if (tipoG.k === 'arr' && tipoG.n == null && init) tipoG = { ...tipoG, n: this.contarSimple(tipoG, init) };
        const previo = this.globales.get(nombre);
        if (!previo || init || (previo.extern && !espec.extern)) {
          // un arreglo declarado sin tamaño toma el del inicializador
          this.globales.set(nombre, { nombre, tipo: previo && tipoG.k === 'arr' && tipoG.n == null && previo.tipo.k === 'arr' ? previo.tipo : tipoG, static: espec.static || Boolean(previo?.static), extern: espec.extern, const: espec.const, init: init || previo?.init || null, arch: init ? this.f[this.i - 1]?.arch : previo?.arch ?? this.f[this.i - 1]?.arch });
        }
      }
      if (this.tomar(',')) continue;
      this.pedir(';');
      return;
    }
  }

  especificadores() {
    const r = { typedef: false, static: false, extern: false, const: false, tipo: null };
    let signo = null, largo = 0, base = null;
    for (;;) {
      this.atributos();
      const t = this.p;
      if (!t || t.t !== 'id') break;
      const v = t.v;
      if (v === 'typedef') { r.typedef = true; this.i++; continue; }
      if (v === 'static') { r.static = true; this.i++; continue; }
      if (v === 'extern') { r.extern = true; this.i++; continue; }
      if (v === 'const') { r.const = true; this.i++; continue; }
      if (CALIFICADORES.has(v)) { this.i++; continue; }
      if (v === 'signed' || v === 'unsigned') { signo = v; this.i++; continue; }
      if (v === 'short') { largo = -1; this.i++; continue; }
      if (v === 'long') { largo++; this.i++; continue; }
      if (v === 'int' || v === 'char' || v === '_Bool' || v === 'void' || v === 'float' || v === 'double') { base = v; this.i++; continue; }
      if (v === 'struct' || v === 'union') { this.i++; r.tipo = this.estructura(v === 'union'); continue; }
      if (v === 'enum') { this.i++; this.enumeracion(); r.tipo = S32; continue; }
      if ((v === 'typeof' || v === '__typeof__') && !r.tipo && !base) { this.i++; this.saltarParentesis(); r.tipo = S32; continue; }
      if (this.tipos.has(v) && !r.tipo && !base && !signo && !largo) { r.tipo = this.tipos.get(v); this.i++; continue; }
      break;
    }
    if (!r.tipo) {
      if (base === 'void') r.tipo = VOID;
      else if (base === 'float' || base === 'double') r.tipo = { k: 'float' };
      else if (base === 'char') r.tipo = signo === 'signed' ? ENTEROS_T.s8 : ENTEROS_T.u8; // en ARM char es sin signo
      else if (base === '_Bool') r.tipo = ENTEROS_T.u8;
      else if (largo === -1) r.tipo = signo === 'unsigned' ? ENTEROS_T.u16 : ENTEROS_T.s16;
      else if (largo >= 2) r.tipo = signo === 'unsigned' ? ENTEROS_T.u64 : ENTEROS_T.s64;
      else if (base === 'int' || signo || largo) r.tipo = signo === 'unsigned' ? ENTEROS_T.u32 : S32;
      else throw new Error(`tipo desconocido en "${this.p?.v}"`);
    }
    return r;
  }

  estructura(union) {
    const attr = {};
    this.atributos(attr);
    let nombre = this.p?.t === 'id' && !this.es('{') ? this.ident() : null;
    this.atributos(attr);
    if (!nombre) nombre = `__anon${this.anonimo++}`;
    const clave = `${union ? 'union' : 'struct'} ${nombre}`;
    if (this.tomar('{')) {
      const campos = [];
      while (!this.tomar('}')) {
        if (this.tomar(';')) continue;
        if (this.es('_Static_assert') || this.es('static_assert')) { this.i++; this.saltarParentesis(); this.tomar(';'); continue; }
        const espec = this.especificadores();
        if (this.tomar(';')) { // struct/union anónima dentro: sus campos se suben
          const sub = this.structs.get(`${espec.tipo.union ? 'union' : 'struct'} ${espec.tipo.n}`);
          if (espec.tipo.k === 'struct' && sub && espec.tipo.n.startsWith('__anon')) campos.push({ n: null, tipo: espec.tipo, anonimo: true });
          continue;
        }
        for (;;) {
          let d = { nombre: null, tipo: espec.tipo };
          if (!this.es(':')) d = this.declarador(espec.tipo);
          let bits = null;
          if (this.tomar(':')) bits = this.constante(this.condicional());
          this.atributos();
          campos.push({ n: d.nombre, tipo: d.tipo, bits });
          if (this.tomar(',')) continue;
          this.pedir(';');
          break;
        }
      }
      this.atributos(attr);
      this.structs.set(clave, { campos, union, packed: Boolean(attr.packed), alinMin: attr.alin ?? 0 });
      return { k: 'struct', n: nombre, union };
    }
    this.atributos();
    return { k: 'struct', n: nombre, union };
  }

  enumeracion() {
    this.atributos();
    if (this.p?.t === 'id' && !this.es('{')) this.i++;
    this.atributos();
    if (this.tomar(':')) this.especificadores(); // enum X : u8
    if (!this.tomar('{')) return;
    let v = 0;
    while (!this.tomar('}')) {
      const n = this.ident();
      if (this.tomar('=')) v = this.constante(this.condicional());
      this.enums.set(n, v);
      v++;
      this.tomar(',');
    }
  }

  // Declarador: devuelve { nombre, tipo, params: [nombres] }
  declarador(base) {
    let ptrs = 0;
    for (;;) {
      this.atributos();
      if (this.tomar('*')) { ptrs++; continue; }
      if (this.es('const') || this.es('volatile') || this.es('restrict') || this.es('__restrict')) { this.i++; continue; }
      break;
    }
    let tipo = base;
    for (let k = 0; k < ptrs; k++) tipo = { k: 'ptr', a: tipo };
    let nombre = null, interno = null, params = null;
    if (this.es('(') && !this.esTipo(1) && !this.es(')', 1)) {
      this.i++;
      interno = this.i;
      // saltar el declarador interno; se aplica al final
      let prof = 1;
      while (prof) { const t = this.f[this.i++]; if (t.v === '(') prof++; else if (t.v === ')') prof--; }
    } else if (this.p?.t === 'id' && !this.esTipo()) nombre = this.ident();
    else if (this.p?.t === 'id' && this.tipos.has(this.p.v) && !this.es('(', 1) && !this.es(')', 1) && !this.es(',', 1)) nombre = this.ident();
    this.atributos();
    const sufijos = [];
    for (;;) {
      if (this.tomar('[')) {
        while (this.es('static') || this.es('const') || this.es('restrict')) this.i++;
        let n = null;
        if (!this.es(']')) n = this.expresion();
        this.pedir(']');
        sufijos.push({ arr: n });
        continue;
      }
      if (this.es('(')) {
        this.i++;
        const lista = [], nombres = [];
        let va = false;
        if (this.es('void') && this.es(')', 1)) this.i++;
        while (!this.tomar(')')) {
          if (this.tomar('...')) { va = true; continue; }
          const e = this.especificadores();
          const d = this.declarador(e.tipo);
          let t = d.tipo;
          if (t.k === 'arr') t = { k: 'ptr', a: t.a };
          if (t.k === 'fn') t = { k: 'ptr', a: t };
          lista.push(t);
          nombres.push(d.nombre);
          this.tomar(',');
        }
        sufijos.push({ fn: lista, va });
        if (!params) params = nombres;
        continue;
      }
      break;
    }
    // aplicar sufijos de derecha a izquierda
    for (let k = sufijos.length - 1; k >= 0; k--) {
      const s = sufijos[k];
      if (s.fn) tipo = { k: 'fn', ret: tipo, params: s.fn, va: s.va };
      else tipo = { k: 'arr', a: tipo, n: s.arr ? this.constanteSegura(s.arr) : null, nExpr: s.arr };
    }
    if (interno !== null) {
      const guardado = this.i;
      this.i = interno;
      const d = this.declarador(tipo);
      this.i = guardado;
      return { nombre: d.nombre, tipo: d.tipo, params: d.params ?? params };
    }
    return { nombre, tipo, params };
  }

  nombreDeTipo() {
    const e = this.especificadores();
    return this.declarador(e.tipo).tipo;
  }

  inicializador() {
    if (this.tomar('{')) {
      const items = [];
      while (!this.tomar('}')) {
        const desig = [];
        for (;;) {
          if (this.tomar('.')) { desig.push({ campo: this.ident() }); continue; }
          if (this.es('[')) { this.i++; const a = this.condicional(); let b = null; if (this.tomar('...')) b = this.condicional(); this.pedir(']'); desig.push({ indice: a, hasta: b }); continue; }
          break;
        }
        if (desig.length) this.pedir('=');
        items.push({ desig, valor: this.inicializador() });
        if (!this.tomar(',')) { this.pedir('}'); break; }
      }
      return { k: 'init', items };
    }
    return this.asignacion();
  }

  // ---------------------------------------------------------------- sentencias
  bloque() {
    this.pedir('{');
    const cuerpo = [];
    while (!this.tomar('}')) {
      if (this.i >= this.f.length) throw new Error('bloque sin cerrar');
      cuerpo.push(this.sentencia());
    }
    return { k: 'bloque', cuerpo };
  }

  sentencia() {
    this.atributos();
    const t = this.p;
    if (t.t === 'p') {
      if (t.v === '{') return this.bloque();
      if (t.v === ';') { this.i++; return { k: 'vacia' }; }
    }
    if (t.t === 'id') {
      switch (t.v) {
        case 'if': {
          this.i++; this.pedir('(');
          const c = this.expresion(); this.pedir(')');
          const s = this.sentencia();
          const sino = this.tomar('else') ? this.sentencia() : null;
          return { k: 'if', c, s, sino };
        }
        case 'while': { this.i++; this.pedir('('); const c = this.expresion(); this.pedir(')'); return { k: 'while', c, s: this.sentencia() }; }
        case 'do': { this.i++; const s = this.sentencia(); this.pedir('while'); this.pedir('('); const c = this.expresion(); this.pedir(')'); this.pedir(';'); return { k: 'do', s, c }; }
        case 'for': {
          this.i++; this.pedir('(');
          let ini = null;
          if (this.esTipo() && !this.esExpresionConTipo()) ini = this.declaracionLocal();
          else { if (!this.es(';')) ini = { k: 'expr', e: this.expresion() }; this.pedir(';'); }
          const c = this.es(';') ? null : this.expresion(); this.pedir(';');
          const paso = this.es(')') ? null : this.expresion(); this.pedir(')');
          return { k: 'for', ini, c, paso, s: this.sentencia() };
        }
        case 'switch': { this.i++; this.pedir('('); const e = this.expresion(); this.pedir(')'); return { k: 'switch', e, s: this.sentencia() }; }
        case 'case': {
          this.i++; const e = this.condicional();
          let hasta = null;
          if (this.tomar('...')) hasta = this.condicional();
          this.pedir(':');
          return { k: 'case', e, hasta };
        }
        case 'default': this.i++; this.pedir(':'); return { k: 'default' };
        case 'break': this.i++; this.pedir(';'); return { k: 'break' };
        case 'continue': this.i++; this.pedir(';'); return { k: 'continue' };
        case 'return': { this.i++; const e = this.es(';') ? null : this.expresion(); this.pedir(';'); return { k: 'return', e }; }
        case 'goto': throw new Error('goto no soportado');
        case 'asm': case '__asm__': case '__asm': this.atributos(); this.tomar(';'); return { k: 'vacia' };
        default:
          if (this.es(':', 1) && !this.tipos.has(t.v)) { this.i += 2; return { k: 'vacia' }; } // etiqueta
          if (this.esTipo() && !this.esExpresionConTipo()) return this.declaracionLocal();
      }
    }
    const e = this.expresion();
    this.pedir(';');
    return { k: 'expr', e };
  }

  // "Tipo" seguido de algo que solo puede ser expresión (p. ej. un typedef usado como nombre de variable)
  esExpresionConTipo() {
    const t = this.p;
    if (!this.tipos.has(t.v)) return false;
    const s = this.ver(1);
    return s && s.t === 'p' && ['=', '(', '[', '.', '->', '++', '--', '+=', '-='].includes(s.v) && s.v !== '(';
  }

  declaracionLocal() {
    const espec = this.especificadores();
    const decls = [];
    if (this.tomar(';')) return { k: 'decl', decls, static: espec.static };
    for (;;) {
      const d = this.declarador(espec.tipo);
      this.atributos();
      let init = null;
      if (this.tomar('=')) init = this.inicializador();
      let tipo = d.tipo;
      if (tipo.k === 'arr' && tipo.n == null && init) tipo = { ...tipo, n: this.contarSimple(tipo, init) };
      if (espec.typedef) this.tipos.set(d.nombre, tipo);
      else decls.push({ nombre: d.nombre, tipo, init, const: espec.const });
      if (this.tomar(',')) continue;
      this.pedir(';');
      break;
    }
    return { k: 'decl', decls, static: espec.static };
  }

  // ---------------------------------------------------------------- expresiones
  expresion() {
    const a = this.asignacion();
    if (!this.es(',')) return a;
    const lista = [a];
    while (this.tomar(',')) lista.push(this.asignacion());
    return { k: 'coma', lista };
  }

  asignacion() {
    const a = this.condicional();
    const t = this.p;
    if (t && t.t === 'p' && ['=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>='].includes(t.v)) {
      this.i++;
      return { k: 'asig', op: t.v, a, b: this.asignacion() };
    }
    return a;
  }

  condicional() {
    const c = this.binaria(0);
    if (this.tomar('?')) {
      const a = this.expresion();
      this.pedir(':');
      const b = this.condicional();
      return { k: 'cond', c, a, b };
    }
    return c;
  }

  binaria(nivel) {
    const NIVELES = [['||'], ['&&'], ['|'], ['^'], ['&'], ['==', '!='], ['<', '>', '<=', '>='], ['<<', '>>'], ['+', '-'], ['*', '/', '%']];
    if (nivel >= NIVELES.length) return this.cast();
    let a = this.binaria(nivel + 1);
    for (;;) {
      const t = this.p;
      if (t && t.t === 'p' && NIVELES[nivel].includes(t.v)) {
        this.i++;
        a = { k: 'bin', op: t.v, a, b: this.binaria(nivel + 1) };
      } else return a;
    }
  }

  unaria() {
    const t = this.p;
    if (t.t === 'p') {
      if (t.v === '++' || t.v === '--') { this.i++; return { k: 'pre', op: t.v, a: this.unaria() }; }
      if (['-', '+', '!', '~', '*', '&'].includes(t.v)) { this.i++; return { k: 'un', op: t.v, a: this.cast() }; }
    }
    if (t.t === 'id' && (t.v === 'sizeof' || t.v === '__alignof__' || t.v === '_Alignof')) {
      this.i++;
      if (this.es('(') && this.esTipo(1)) { this.i++; const tipo = this.nombreDeTipo(); this.pedir(')'); return { k: 'sizeof', tipo }; }
      return { k: 'sizeof', e: this.unaria() };
    }
    if (this.es('(') && this.esTipo(1)) return this.cast();
    return this.postfija(this.primaria());
  }

  // expresión-cast de C: (tipo) expresión-cast | expresión-unaria
  cast() {
    if (this.es('(') && this.esTipo(1)) {
      const guardado = this.i;
      this.i++;
      const tipo = this.nombreDeTipo();
      this.pedir(')');
      if (this.es('{')) { const init = this.inicializador(); return this.postfija({ k: 'literal', tipo, init }); }
      if (this.es(')') || this.es(';') || this.es(',')) { this.i = guardado; return this.postfija(this.primaria()); }
      return { k: 'cast', tipo, a: this.cast() };
    }
    return this.unaria();
  }

  primaria() {
    const t = this.p;
    if (!t) throw new Error('fin inesperado');
    if (t.t === 'num') { this.i++; return { k: 'num', v: valorNumero(t.v), txt: t.v }; }
    if (t.t === 'chr') { this.i++; return { k: 'num', v: valorCaracter(t.v), txt: t.v }; }
    if (t.t === 'str') {
      let v = '';
      while (this.p?.t === 'str') { v += JSON.parse(this.p.v.replace(/\\x([0-9a-fA-F]{2})/g, '\\u00$1')); this.i++; }
      return { k: 'str', v };
    }
    if (t.t === 'id') {
      this.i++;
      if (this.enums.has(t.v)) return { k: 'num', v: this.enums.get(t.v), txt: t.v };
      return { k: 'id', v: t.v };
    }
    if (t.v === '(') {
      this.i++;
      if (this.es('{')) { const b = this.bloque(); this.pedir(')'); return { k: 'bloqueExpr', b }; }
      const e = this.expresion();
      this.pedir(')');
      return { k: 'paren', e };
    }
    throw new Error(`expresión inesperada en "${t.v}"`);
  }

  postfija(a) {
    for (;;) {
      if (this.tomar('[')) { const i = this.expresion(); this.pedir(']'); a = { k: 'indice', a, i }; continue; }
      if (this.es('(')) {
        this.i++;
        const args = [];
        while (!this.tomar(')')) { args.push(this.asignacion()); this.tomar(','); }
        a = { k: 'llamada', f: a, args };
        continue;
      }
      if (this.tomar('.')) { a = { k: 'campo', a, n: this.ident(), flecha: false }; continue; }
      if (this.tomar('->')) { a = { k: 'campo', a, n: this.ident(), flecha: true }; continue; }
      if (this.es('++') || this.es('--')) { const op = this.p.v; this.i++; a = { k: 'post', op, a }; continue; }
      return a;
    }
  }

  // Elementos de un arreglo sin tamaño según su inicializador (designadores y llaves omitidas)
  contarSimple(t, init) {
    if (init.k === 'str') return init.v.length + 1;
    if (init.k !== 'init') return null;
    const porElem = this.escalares(t.a);
    let i = 0, max = 0, pend = 0;
    for (const it of init.items) {
      const d = it.desig[0];
      if (d && d.indice) { const v = this.constanteSegura(d.hasta ?? d.indice); if (v != null) i = v; pend = 0; }
      if (it.valor.k === 'init' || it.valor.k === 'str' || porElem <= 1 || it.desig.length) i++;
      else if (++pend >= porElem) { pend = 0; i++; }
      max = Math.max(max, i + (pend ? 1 : 0));
    }
    return max;
  }

  escalares(t) {
    if (t.k === 'arr') return (t.n ?? 1) * this.escalares(t.a);
    if (t.k !== 'struct') return 1;
    const s = this.structs.get(`${t.union ? 'union' : 'struct'} ${t.n}`);
    if (!s) return 1;
    const campos = s.campos.filter((c) => c.n !== null || (c.bits == null && c.tipo.k === 'struct'));
    if (t.union) return campos.length ? this.escalares(campos[0].tipo) : 1;
    return campos.reduce((n, c) => n + (c.bits != null ? 1 : this.escalares(c.tipo)), 0);
  }

  // ---------------------------------------------------------------- constantes
  constanteSegura(e) { try { return this.constante(e); } catch { return null; } }

  constante(e) {
    switch (e.k) {
      case 'num': return e.v;
      case 'paren': return this.constante(e.e);
      case 'id': if (this.enums.has(e.v)) return this.enums.get(e.v); throw new Error(`no es constante: ${e.v}`);
      case 'un': {
        const a = this.constante(e.a);
        return e.op === '-' ? -a : e.op === '+' ? a : e.op === '!' ? +!a : e.op === '~' ? ~a : (() => { throw new Error('unaria'); })();
      }
      case 'cast': return this.constante(e.a);
      case 'cond': return this.constante(e.c) ? this.constante(e.a) : this.constante(e.b);
      case 'sizeof': return this.tamano(e.tipo ?? this.tipoDeExpresionSimple(e.e));
      case 'bin': {
        const a = this.constante(e.a), b = this.constante(e.b);
        switch (e.op) {
          case '+': return a + b; case '-': return a - b; case '*': return a * b;
          case '/': return Math.trunc(a / b); case '%': return a % b;
          case '<<': return a * 2 ** b; case '>>': return Math.floor(a / 2 ** b);
          case '&': return a & b; case '|': return a | b; case '^': return a ^ b;
          case '<': return +(a < b); case '>': return +(a > b); case '<=': return +(a <= b); case '>=': return +(a >= b);
          case '==': return +(a === b); case '!=': return +(a !== b); case '&&': return +(a && b); case '||': return +(a || b);
        }
      }
    }
    throw new Error(`no es constante (${e.k})`);
  }

  tipoDeExpresionSimple(e) {
    if (e.k === 'id' && this.globales.has(e.v)) return this.globales.get(e.v).tipo;
    if (e.k === 'paren') return this.tipoDeExpresionSimple(e.e);
    throw new Error('sizeof de expresión');
  }

  // Tamaño en bytes (como en el GBA)
  tamano(t) {
    switch (t.k) {
      case 'int': return t.bits / 8;
      case 'ptr': case 'fn': return 4;
      case 'float': return 4;
      case 'arr': return (t.n ?? 0) * this.tamano(t.a);
      case 'struct': {
        const s = this.structs.get(`${t.union ? 'union' : 'struct'} ${t.n}`);
        if (!s) throw new Error(`struct desconocido ${t.n}`);
        return this.disposicion(t).tam;
      }
    }
    return 0;
  }

  alineacion(t) {
    switch (t.k) {
      case 'int': return t.bits / 8;
      case 'ptr': case 'fn': case 'float': return 4;
      case 'arr': return this.alineacion(t.a);
      case 'struct': return this.disposicion(t).alin;
    }
    return 1;
  }

  // Desplazamiento de cada campo (con campos de bits como GCC para ARM)
  disposicion(t) {
    const clave = `${t.union ? 'union' : 'struct'} ${t.n}`;
    const s = this.structs.get(clave);
    if (s.disp) return s.disp;
    let off = 0, alin = 1, bitOff = 0, bitBase = -1, bitTam = 0, tam = 0;
    const campos = [];
    for (const c of s.campos) {
      const a = s.packed ? 1 : this.alineacion(c.tipo);
      alin = Math.max(alin, a);
      if (c.bits != null) {
        const tamU = this.tamano(c.tipo);
        if (bitBase < 0 || bitOff + c.bits > tamU * 8 || bitTam !== tamU) {
          if (bitBase >= 0) off = bitBase + bitTam;
          off = Math.ceil(off / a) * a;
          bitBase = off; bitOff = 0; bitTam = tamU;
        }
        campos.push({ ...c, off: bitBase, bit: bitOff });
        bitOff += c.bits;
        if (s.union) { tam = Math.max(tam, tamU); bitBase = -1; }
        continue;
      }
      if (bitBase >= 0) { off = bitBase + bitTam; bitBase = -1; }
      if (s.union) { campos.push({ ...c, off: 0 }); tam = Math.max(tam, this.tamano(c.tipo)); continue; }
      off = Math.ceil(off / a) * a;
      campos.push({ ...c, off });
      off += this.tamano(c.tipo);
    }
    if (bitBase >= 0) off = bitBase + bitTam;
    if (!s.union) tam = off;
    // El juego se compila con -mabi=apcs-gnu: todo struct/union no packed mide un múltiplo de 4 y se alinea a 4
    // (structure-size-boundary=32). Se nota en tablas como union AffineAnimCmd, de 8 bytes y no 6.
    if (!s.packed) alin = Math.max(alin, 4);
    if (s.alinMin) alin = Math.max(alin, s.alinMin);
    tam = Math.ceil(tam / alin) * alin;
    s.disp = { campos, tam, alin };
    return s.disp;
  }
}

const ENTEROS_T = Object.fromEntries(Object.entries(ENTEROS).map(([k, [b, c]]) => [k, int(k, b, c)]));
