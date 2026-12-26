// WebSocket mínimo (RFC 6455) sin dependencias: solo mensajes de texto, sin fragmentar,
// con tamaño máximo. Cualquier cosa rara cierra la conexión.
import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_PENDIENTE = 1 << 20; // si el cliente no lee, no le acumulamos más de 1 MB

export class Conexion extends EventEmitter {
  constructor(socket, maxMensaje) {
    super();
    this.socket = socket;
    this.max = maxMensaje;
    this.buf = Buffer.alloc(0);
    this.cerrada = false;
    this.avisada = false;
    this.vivo = true;
    this.utf8 = new TextDecoder('utf-8', { fatal: true });
    socket.setNoDelay(true);
    socket.on('data', (d) => this._datos(d));
    socket.on('close', () => this._fin());
    socket.on('error', () => this._fin());
  }

  _datos(d) {
    if (this.cerrada) return;
    this.buf = this.buf.length ? Buffer.concat([this.buf, d]) : d;
    for (;;) {
      if (this.buf.length < 2) return;
      const b0 = this.buf[0], b1 = this.buf[1];
      const fin = (b0 & 0x80) !== 0, op = b0 & 0x0F;
      let largo = b1 & 0x7F, i = 2;
      if (b0 & 0x70) return this.cerrar(1002, 'bits reservados');
      if (!(b1 & 0x80)) return this.cerrar(1002, 'falta la máscara');
      if (largo === 126) {
        if (this.buf.length < 4) return;
        largo = this.buf.readUInt16BE(2); i = 4;
      } else if (largo === 127) {
        if (this.buf.length < 10) return;
        if (this.buf.readUInt32BE(2) !== 0) return this.cerrar(1009, 'mensaje demasiado grande');
        largo = this.buf.readUInt32BE(6); i = 10;
      }
      if (largo > this.max) return this.cerrar(1009, 'mensaje demasiado grande');
      if (this.buf.length < i + 4 + largo) return;
      const mascara = this.buf.subarray(i, i + 4);
      const datos = Buffer.from(this.buf.subarray(i + 4, i + 4 + largo));
      for (let k = 0; k < largo; k++) datos[k] ^= mascara[k & 3];
      this.buf = this.buf.subarray(i + 4 + largo);

      if (op >= 8) { // control
        if (!fin || largo > 125) return this.cerrar(1002, 'control inválido');
        if (op === 0x8) return this.cerrar(1000, '');
        if (op === 0x9) this._enviar(0xA, datos);
        else if (op === 0xA) this.vivo = true;
        else return this.cerrar(1002, 'opcode desconocido');
        continue;
      }
      if (!fin || op !== 0x1) return this.cerrar(1003, 'solo texto sin fragmentar');
      let texto;
      try { texto = this.utf8.decode(datos); } catch { return this.cerrar(1007, 'utf-8 inválido'); }
      this.vivo = true;
      this.emit('mensaje', texto);
      if (this.cerrada) return;
    }
  }

  _enviar(op, datos) {
    if (this.cerrada || this.socket.destroyed) return;
    if (this.socket.writableLength > MAX_PENDIENTE) { this.socket.destroy(); return; }
    const n = datos.length;
    let cab;
    if (n < 126) cab = Buffer.from([0x80 | op, n]);
    else if (n < 65536) { cab = Buffer.alloc(4); cab[0] = 0x80 | op; cab[1] = 126; cab.writeUInt16BE(n, 2); }
    else { cab = Buffer.alloc(10); cab[0] = 0x80 | op; cab[1] = 127; cab.writeUInt32BE(n, 6); }
    this.socket.write(Buffer.concat([cab, datos]));
  }

  enviar(texto) { this._enviar(0x1, Buffer.from(texto, 'utf8')); }
  ping() { this._enviar(0x9, Buffer.alloc(0)); }

  cerrar(codigo = 1000, motivo = '') {
    if (this.cerrada) return;
    const m = Buffer.from(String(motivo).slice(0, 60), 'utf8');
    const d = Buffer.alloc(2 + m.length);
    d.writeUInt16BE(codigo);
    m.copy(d, 2);
    this._enviar(0x8, d);
    this.cerrada = true;
    this.socket.end();
    setTimeout(() => this.socket.destroy(), 2000).unref();
    this._fin();
  }

  _fin() {
    this.cerrada = true;
    if (this.avisada) return;
    this.avisada = true;
    this.emit('cerrada');
  }
}

// Acepta el "upgrade" HTTP -> WebSocket. Devuelve la Conexion o null si la petición no es válida.
export function aceptar(req, socket, cabeza, maxMensaje) {
  const rechazar = (estado) => {
    socket.end(`HTTP/1.1 ${estado}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
    return null;
  };
  const clave = req.headers['sec-websocket-key'];
  if (String(req.headers.upgrade).toLowerCase() !== 'websocket' || req.headers['sec-websocket-version'] !== '13'
    || typeof clave !== 'string' || !/^[A-Za-z0-9+/]{22}==$/.test(clave)) return rechazar('400 Bad Request');
  // Solo páginas servidas por este mismo servidor (evita que otra web use tu navegador para conectarse)
  const origen = req.headers.origin;
  if (origen !== undefined) {
    let host = null;
    try { host = new URL(origen).host; } catch { /* inválido */ }
    if (!host || host !== req.headers.host) return rechazar('403 Forbidden');
  }
  const acepta = crypto.createHash('sha1').update(clave + GUID).digest('base64');
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n'
    + `Sec-WebSocket-Accept: ${acepta}\r\n\r\n`);
  const con = new Conexion(socket, maxMensaje);
  if (cabeza && cabeza.length) con._datos(cabeza);
  return con;
}
