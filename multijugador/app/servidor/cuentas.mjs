// Cuentas de jugador: nombre reservado, contraseña y cómo se ve tu personaje.
// - La contraseña nunca se guarda: solo su huella con scrypt (sal al azar por cuenta) y se compara en tiempo
//   constante. Tampoco se escribe en el registro.
// - Al entrar se da un pase (token) al azar para volver a entrar sin escribirla; se guarda solo su SHA-256 y caduca.
// - Límite de intentos por IP y por cuenta, y de cuentas nuevas por IP.
// - Todo va a app/cuentas/cuentas.json (fuera de lo que sirve el servidor; no se sube a git), escrito de forma
//   atómica (archivo temporal y luego se reemplaza).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { limpiarNombre, esIdPersonaje } from '../publico/reglas.js';
import { limpiarColores } from '../publico/apariencia.js';
import { PROPIO, limpiarPropio } from '../publico/vestuario.js';

const scrypt = promisify(crypto.scrypt);
const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const LARGO_HUELLA = 32;
export const CONTRASENA_MIN = 6;
export const CONTRASENA_MAX = 64;
const PASE_DIAS = 30;
const MAX_PASES = 5; // sesiones abiertas a la vez por cuenta (navegadores distintos)
const MAX_CUENTAS = 500;

class Cubeta {
  constructor(capacidad, porSegundo) { this.capacidad = capacidad; this.ritmo = porSegundo; this.fichas = capacidad; this.t = Date.now(); }
  tomar() {
    const ahora = Date.now();
    this.fichas = Math.min(this.capacidad, this.fichas + ((ahora - this.t) / 1000) * this.ritmo);
    this.t = ahora;
    if (this.fichas < 1) return false;
    this.fichas -= 1;
    return true;
  }
}

const sha = (t) => crypto.createHash('sha256').update(t, 'utf8').digest('hex');
const clave = (nombre) => nombre.toLocaleLowerCase('es');

// Apariencia tal como llega: { base: id de personaje, colores: { "0": "#rrggbb", ... } }, o el personaje propio por
// capas: { base: 'propio', partes: { pelo: 2, ... }, colores: { pelo: '#rrggbb', ... } }
export function limpiarApariencia(a, personajes) {
  if (a && typeof a === 'object' && a.base === PROPIO) return limpiarPropio(a);
  const base = a && typeof a === 'object' && esIdPersonaje(a.base) && personajes.has(a.base) ? a.base : null;
  return base ? { base, colores: limpiarColores(a.colores) } : null;
}

export class Cuentas {
  // archivo: dónde se guardan (null = solo en memoria, para pruebas)
  constructor({ archivo = null, log = () => {}, scryptOpciones = SCRYPT } = {}) {
    this.archivo = archivo;
    this.log = log;
    this.scrypt = scryptOpciones;
    this.lista = new Map(); // nombre en minúsculas -> cuenta
    this.porIp = new Map(); // ip -> { intentos, nuevas }
    this.porCuenta = new Map(); // nombre en minúsculas -> intentos
    this.guardando = null;
    this.mercado = null; // el comercio (servidor/mercado.mjs): va en el mismo archivo para guardarse junto con las cuentas
    if (archivo && fs.existsSync(archivo)) {
      const datos = JSON.parse(fs.readFileSync(archivo, 'utf8'));
      if (datos?.mercado && typeof datos.mercado === 'object') this.mercado = datos.mercado;
      for (const c of Object.values(datos?.cuentas ?? {})) {
        if (c && limpiarNombre(c.nombre) === c.nombre && typeof c.sal === 'string' && typeof c.huella === 'string') {
          this.lista.set(clave(c.nombre), { ...c, pases: Array.isArray(c.pases) ? c.pases : [] });
        }
      }
    }
  }

  get cantidad() { return this.lista.size; }
  existe(nombre, salvo = null) {
    const k = clave(nombre);
    for (const c of this.lista.values()) {
      if (c !== salvo && (clave(c.nombre) === k || (c.origen && clave(c.origen) === k))) return true;
    }
    return false;
  }
  // La cuenta con ese nombre (ya limpio), o null
  cuenta(nombre) { return typeof nombre === 'string' ? this.lista.get(clave(nombre)) ?? null : null; }

  limites(ip) {
    let l = this.porIp.get(ip);
    if (!l) { l = { intentos: new Cubeta(8, 1 / 8), nuevas: new Cubeta(3, 1 / 1200) }; this.porIp.set(ip, l); }
    return l;
  }

  async huella(contrasena, sal) {
    return (await scrypt(contrasena, Buffer.from(sal, 'hex'), LARGO_HUELLA, this.scrypt)).toString('hex');
  }

  // Da un pase nuevo (el token solo lo ve el navegador; aquí queda su SHA-256)
  pase(c) {
    const token = crypto.randomBytes(32).toString('hex');
    const ahora = Date.now();
    c.pases = c.pases.filter((p) => p.vence > ahora).slice(-(MAX_PASES - 1));
    c.pases.push({ h: sha(token), vence: ahora + PASE_DIAS * 86400000 });
    this.guardar();
    return token;
  }

  // Crea una cuenta. Devuelve { cuenta, token } o { codigo, error }
  async crear(nombreCrudo, contrasena, apariencia, ip) {
    const nombre = limpiarNombre(nombreCrudo);
    if (!nombre) return { codigo: 'nombre', error: 'Nombre inválido: usa letras y números (máximo 16).' };
    if (typeof contrasena !== 'string' || contrasena.length < CONTRASENA_MIN || contrasena.length > CONTRASENA_MAX) {
      return { codigo: 'contrasena', error: `La contraseña debe tener de ${CONTRASENA_MIN} a ${CONTRASENA_MAX} caracteres.` };
    }
    if (this.existe(nombre)) return { codigo: 'cuenta_existe', error: 'Ya hay una cuenta con ese nombre.' };
    if (this.lista.size >= MAX_CUENTAS) return { codigo: 'cuentas_llenas', error: 'El servidor ya no admite más cuentas.' };
    if (!this.limites(ip).nuevas.tomar()) return { codigo: 'rapido', error: 'Ya creaste varias cuentas; espera un rato.' };
    const sal = crypto.randomBytes(16).toString('hex');
    const huella = await this.huella(contrasena, sal);
    if (this.existe(nombre)) return { codigo: 'cuenta_existe', error: 'Ya hay una cuenta con ese nombre.' }; // la creó otro mientras
    const c = { nombre, sal, huella, creada: new Date().toISOString(), apariencia, pases: [] };
    this.lista.set(clave(nombre), c);
    this.log(`cuenta nueva: ${nombre}`);
    return { cuenta: c, token: this.pase(c) };
  }

  // Entra con nombre y contraseña. Devuelve { cuenta, token } o { codigo, error } (sin decir si el nombre existe)
  async verificar(nombreCrudo, contrasena, ip) {
    const nombre = limpiarNombre(nombreCrudo);
    if (!this.limites(ip).intentos.tomar()) return { codigo: 'rapido', error: 'Demasiados intentos; espera un minuto.' };
    const k = nombre ? clave(nombre) : '';
    let intentos = this.porCuenta.get(k);
    if (!intentos) { intentos = new Cubeta(5, 1 / 30); this.porCuenta.set(k, intentos); }
    if (!intentos.tomar()) return { codigo: 'rapido', error: 'Demasiados intentos con esa cuenta; espera un minuto.' };
    const c = nombre ? this.lista.get(k) : null;
    const malo = { codigo: 'contrasena', error: 'Nombre o contraseña incorrectos.' };
    if (typeof contrasena !== 'string' || contrasena.length > CONTRASENA_MAX) return malo;
    // sin cuenta igual se calcula una huella, para que no se note en el tiempo de respuesta
    const huella = await this.huella(contrasena, c ? c.sal : '00'.repeat(16));
    if (!c || this.lista.get(k) !== c || c.huella.length !== huella.length || !crypto.timingSafeEqual(Buffer.from(huella, 'hex'), Buffer.from(c.huella, 'hex'))) return malo;
    return { cuenta: c, revision: c.huella };
  }

  async entrar(nombre, contrasena, ip) {
    const r = await this.verificar(nombre, contrasena, ip);
    if (r.error) return r;
    if (r.cuenta.huella !== r.revision || this.cuenta(limpiarNombre(nombre)) !== r.cuenta) return { codigo: 'cuenta', error: 'Vuelve a entrar.' };
    return { cuenta: r.cuenta, token: this.pase(r.cuenta) };
  }

  async actualizar(m, ip, ocupado, mercado) {
    const r = await this.verificar(m.nombre, m.contrasena, ip);
    if (r.error) return r;
    const c = r.cuenta, nombre = m.nuevoNombre ? limpiarNombre(m.nuevoNombre) : c.nombre;
    const nueva = m.nuevaClave ?? '';
    const fallo = error => ({ codigo: 'cuenta', error });
    if (!nombre || (m.nuevoNombre && nombre !== m.nuevoNombre)) return fallo('El nuevo nombre no es válido.');
    if (typeof nueva !== 'string' || (nueva && (nueva.length < CONTRASENA_MIN || nueva.length > CONTRASENA_MAX))) return fallo('Usa de 6 a 64 caracteres para la nueva contraseña.');
    if (!nueva && nombre === c.nombre) return fallo('Escribe un nombre o una contraseña diferente.');
    const sal = crypto.randomBytes(16).toString('hex');
    const huella = await this.huella(nueva || m.contrasena, sal);
    if (c.huella !== r.revision || ocupado(c, nombre)) return fallo('La cuenta está en uso o cambió. Cierra el juego y vuelve a intentarlo.');
    if (this.existe(nombre, c)) return fallo('Ese nombre ya está reservado.');
    // El nombre original identifica permisos, ofertas y entregas. Nunca se reasigna.
    const anterior = { ...c }, cambios = [], k = clave(c.nombre);
    const cambiar = (obj, campo, valor) => { cambios.push([obj, campo, obj[campo]]); obj[campo] = valor; };
    try {
      if (nombre !== c.nombre) {
        for (const otra of this.lista.values()) for (const campo of ['amigos', 'solicitudes']) {
          const lista = otra[campo];
          if (Array.isArray(lista) && lista.some(n => typeof n === 'string' && clave(n) === k))
            cambiar(otra, campo, lista.map(n => typeof n === 'string' && clave(n) === k ? nombre : n));
        }
        for (const o of mercado.ofertas.values()) if (o.de === clave(c.origen ?? c.nombre)) cambiar(o, 'nombre', nombre);
        mercado.guardarEnCuentas();
        c.origen ??= c.nombre;
        this.lista.delete(k);
        this.lista.set(clave(nombre), c);
      }
      Object.assign(c, { nombre, sal, huella, pases: [] });
      this.escribir();
    } catch (e) {
      this.lista.delete(clave(nombre));
      if (!anterior.origen) delete c.origen;
      Object.assign(c, anterior);
      this.lista.set(k, c);
      for (const [obj, campo, valor] of cambios) obj[campo] = valor;
      throw e;
    }
    return { nombre };
  }

  // Entra con un pase guardado en el navegador
  conPase(token, ip) {
    if (typeof token !== 'string' || !/^[0-9a-f]{64}$/.test(token)) return { codigo: 'pase', error: 'Tu sesión caducó: entra con tu contraseña.' };
    if (!this.limites(ip).intentos.tomar()) return { codigo: 'rapido', error: 'Demasiados intentos; espera un minuto.' };
    const h = Buffer.from(sha(token), 'hex'), ahora = Date.now();
    for (const c of this.lista.values()) {
      for (const p of c.pases) {
        if (p.vence > ahora && crypto.timingSafeEqual(h, Buffer.from(p.h, 'hex'))) return { cuenta: c, token };
      }
    }
    return { codigo: 'pase', error: 'Tu sesión caducó: entra con tu contraseña.' };
  }

  cambiarApariencia(c, apariencia) {
    c.apariencia = apariencia;
    this.guardar();
  }

  // Escribe el archivo (agrupando cambios seguidos)
  guardar() {
    if (!this.archivo || this.guardando) return;
    this.guardando = setTimeout(() => {
      this.guardando = null;
      try { this.escribir(); } catch (e) { this.log(`Aviso: no pude guardar las cuentas: ${e.message}`); }
    }, 200);
    this.guardando.unref?.();
  }

  escribir() {
    if (!this.archivo) return;
    fs.mkdirSync(path.dirname(this.archivo), { recursive: true });
    const datos = { version: 1, cuentas: Object.fromEntries([...this.lista].map(([k, c]) => [k, c])), ...(this.mercado ? { mercado: this.mercado } : {}) };
    const tmp = `${this.archivo}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(datos), { mode: 0o600 });
    fs.renameSync(tmp, this.archivo);
  }

  cerrar() {
    if (this.guardando) { clearTimeout(this.guardando); this.guardando = null; this.escribir(); }
  }
}
