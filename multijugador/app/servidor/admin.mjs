// El panel de admin (tecla K en el juego, solo lo ven los admins): ver quién está conectado y dónde, ir con alguien o
// traerlo, curar su equipo, sacarlo del servidor, regalar objetos, dinero y POKéMON (también shiny), cambiar la
// probabilidad de los shiny y mandar un aviso a todos.
//
// Quién es admin lo dice cuentas/admin.json (fuera de publico/ y datos/: no se sirve):
//   { "admins": ["NombreDeTuCuenta"], "tasaShiny": 4096 }
// Solo cuentas (con contraseña), nunca invitados. El archivo se vuelve a leer si cambia: para hacerte admin basta con
// escribir tu nombre ahí y volver a entrar al juego (F5). Cada mensaje se revisa otra vez (¿es admin?, ¿existe ese
// jugador, ese objeto, esa especie?) y cada acción queda en la consola del servidor.
import fs from 'node:fs';
import { MAX_EQUIPO } from './combate/pokemon.mjs';
import { MAX_CAJA } from './historia.mjs';
import { MAX_DINERO } from './mochila.mjs';
import { TASA_SHINY, TASA_MAX, MULT_AMULETO, AMULETO, probShiny, unoDe, restanteAmuleto } from './shiny.mjs';
import { limpiarTexto } from '../publico/reglas.js';

export const MAX_ANUNCIO = 120;
const BOLSILLOS_UNICOS = [11, 100]; // objetos clave y MT: se tienen o no se tienen
const esEntero = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
const minus = (s) => String(s).toLocaleLowerCase('es');
const tasaValida = (t) => esEntero(t, 1, TASA_MAX);

export class Admin {
  // archivo: cuentas/admin.json (null = solo en memoria, para las pruebas); admins y tasaShiny: los de arranque
  constructor(juego, { archivo = null, admins = [], tasaShiny = TASA_SHINY } = {}) {
    this.juego = juego;
    this.archivo = archivo;
    this.nombres = admins.filter((n) => typeof n === 'string');
    this.tasaShiny = tasaValida(tasaShiny) ? tasaShiny : TASA_SHINY;
    this.visto = null; // cuándo cambió el archivo la última vez que se leyó
    if (archivo) this.leer(true);
  }

  get datos() { return this.juego.peleas?.datos ?? null; }

  // Lee el archivo si cambió (y lo crea vacío la primera vez, para que se vea dónde poner tu nombre)
  leer(crear = false) {
    if (!this.archivo) return;
    let st;
    try { st = fs.statSync(this.archivo); } catch {
      if (crear) this.escribir();
      return;
    }
    if (st.mtimeMs === this.visto) return;
    this.visto = st.mtimeMs;
    try {
      const d = JSON.parse(fs.readFileSync(this.archivo, 'utf8'));
      this.nombres = (Array.isArray(d?.admins) ? d.admins : []).filter((n) => typeof n === 'string' && n.length <= 40).slice(0, 50);
      if (tasaValida(d?.tasaShiny)) this.tasaShiny = d.tasaShiny;
    } catch (e) {
      this.juego.log?.(`Aviso: no pude leer ${this.archivo} (${e.message}); los admins siguen como estaban.`);
    }
  }

  escribir() {
    if (!this.archivo) return;
    try {
      fs.writeFileSync(`${this.archivo}.tmp`, `${JSON.stringify({ admins: this.nombres, tasaShiny: this.tasaShiny }, null, 2)}\n`);
      fs.renameSync(`${this.archivo}.tmp`, this.archivo);
      this.visto = fs.statSync(this.archivo).mtimeMs;
    } catch (e) { this.juego.log?.(`Aviso: no pude guardar ${this.archivo}: ${e.message}`); }
  }

  get admins() { this.leer(); return this.nombres; }

  // Solo una cuenta cuyo nombre esté en la lista (los invitados no pueden usar el nombre de una cuenta)
  esAdmin(j) {
    if (!j?.cuenta || typeof j.cuenta.nombre !== 'string') return false;
    const n = minus(j.cuenta.origen ?? j.cuenta.nombre);
    return this.admins.some((a) => minus(a) === n);
  }

  // ------------------------------------------------------------ lo que ve el panel

  resumen() {
    const juego = this.juego;
    const jugadores = [...juego.jugadores.values()].map((o) => {
      const m = juego.mapaDe(o);
      return {
        id: o.id, nombre: o.nombre, cuenta: Boolean(o.cuenta), admin: this.esAdmin(o), region: o.region ?? null,
        lugar: m?.nombre ?? '', mapa: o.mapa, x: o.x, y: o.y, pelea: Boolean(o.pelea), historia: Boolean(juego.enHistoria?.(o)),
        dinero: juego.mochila?.activa(o) ? o.dinero : null, amuleto: Math.ceil(restanteAmuleto(o) / 60000),
        equipo: (o.equipo ?? []).slice(0, MAX_EQUIPO).map((s) => [s.especie, s.nivel, s.shiny ? 1 : 0]),
      };
    });
    return {
      jugadores, tasaShiny: this.tasaShiny, amuleto: MULT_AMULETO,
      prob: unoDe(probShiny(this.tasaShiny)), probAmuleto: unoDe(probShiny(this.tasaShiny, true)),
    };
  }

  responder(j, texto = '', error = false) {
    this.juego.enviar(j, { t: 'admin', ...this.resumen(), ...(texto ? { texto, error } : {}) });
  }

  // ------------------------------------------------------------ acciones

  mensaje(j, m) {
    if (!this.esAdmin(j)) return this.juego.error(j, 'admin', 'Eso solo lo puede hacer un admin.');
    const accion = typeof m.accion === 'string' ? m.accion : 'ver';
    if (accion === 'ver') return this.responder(j);
    if (accion === 'shiny') return this.cambiarTasa(j, m.tasa);
    if (accion === 'anuncio') return this.anunciar(j, m.texto);
    // las demás son sobre un jugador conectado (si no se dice cuál, tú)
    const o = m.id === undefined ? j : esEntero(m.id, 1, 2 ** 31) ? this.juego.jugadores.get(m.id) : null;
    if (!o) return this.responder(j, 'Ese jugador ya no está conectado.', true);
    switch (accion) {
      case 'ir': return this.ir(j, o);
      case 'traer': return this.traer(j, o);
      case 'curar': return this.curar(j, o);
      case 'expulsar': return this.expulsar(j, o);
      case 'objeto': return this.darObjeto(j, o, m.obj, m.n);
      case 'dinero': return this.darDinero(j, o, m.n);
      case 'pokemon': return this.darPokemon(j, o, m.especie, m.nivel, m.shiny === true);
      default: return this.responder(j, 'No conozco esa acción.', true);
    }
  }

  anotar(j, que) { this.juego.log(`[admin] ${j.nombre}: ${que}`); }

  ir(j, o) {
    if (o === j) return this.responder(j, 'Ya estás contigo mismo.', true);
    if (j.pelea) return this.responder(j, 'Termina tu pelea primero.', true);
    if (!this.juego.teletransportar(j, o.mapa, o.x, o.y, o.dir)) return this.responder(j, `No pude llevarte con ${o.nombre} (¿está en otra región?).`, true);
    this.anotar(j, `fue con ${o.nombre}`);
    return this.responder(j, `Estás con ${o.nombre}.`);
  }

  traer(j, o) {
    if (o === j) return this.responder(j, 'Ya estás aquí.', true);
    if (o.pelea) return this.responder(j, `${o.nombre} está peleando; espera a que termine.`, true);
    if (!this.juego.teletransportar(o, j.mapa, j.x, j.y, j.dir)) return this.responder(j, `No pude traer a ${o.nombre} (¿es de otra región?).`, true);
    this.juego.enviar(o, { t: 'aviso', texto: `Un admin (${j.nombre}) te llevó a donde está.` });
    this.anotar(j, `trajo a ${o.nombre}`);
    return this.responder(j, `${o.nombre} está contigo.`);
  }

  curar(j, o) {
    if (o.pelea) return this.responder(j, `${o.nombre} está peleando; espera a que termine.`, true);
    this.juego.mochila.curar(o);
    if (o !== j) this.juego.enviar(o, { t: 'aviso', texto: 'Un admin curó a tus POKéMON.' });
    this.anotar(j, `curó a ${o.nombre}`);
    return this.responder(j, `Equipo de ${o.nombre} curado.`);
  }

  expulsar(j, o) {
    if (o === j) return this.responder(j, 'No te puedes sacar a ti mismo.', true);
    this.anotar(j, `sacó a ${o.nombre}`);
    this.juego.rechazar(o, 'expulsado', 'Un admin te sacó del servidor.');
    this.juego.salir?.(o);
    return this.responder(j, `${o.nombre} salió del servidor.`);
  }

  // Los regalos van a la mochila, el dinero y el equipo de las cuentas en la historia (los invitados no tienen)
  darObjeto(j, o, id, n) {
    const mochila = this.juego.mochila;
    if (!mochila?.activa(o)) return this.responder(j, `${o.nombre} no tiene mochila (solo las cuentas que juegan la historia).`, true);
    if (!mochila.existe(id)) return this.responder(j, 'Ese objeto no existe.', true);
    const unico = BOLSILLOS_UNICOS.includes(this.datos.bolsillo(id)) && this.datos.enObj(id) !== AMULETO; // el amuleto se gasta
    const cuantos = unico ? 1 : esEntero(n, 1, 99) ? n : 1;
    if (unico && o.mochila.has(id)) return this.responder(j, `${o.nombre} ya tiene ${mochila.nombre(id)}.`, true);
    if (!mochila.regalar(o, id, cuantos)) return this.responder(j, `A ${o.nombre} no le cabe en la mochila.`, true);
    this.anotar(j, `dio ${cuantos} × ${mochila.nombre(id)} a ${o.nombre}`);
    return this.responder(j, `${o.nombre} recibió ${cuantos} × ${mochila.nombre(id)}.`);
  }

  // n puede ser negativo (para quitar); nunca baja de 0 ni pasa del máximo
  darDinero(j, o, n) {
    const mochila = this.juego.mochila;
    if (!mochila?.activa(o)) return this.responder(j, `${o.nombre} no tiene dinero propio (solo las cuentas que juegan la historia).`, true);
    if (!esEntero(n, -MAX_DINERO, MAX_DINERO) || n === 0) return this.responder(j, `La cantidad va de −${MAX_DINERO} a ${MAX_DINERO} (sin 0).`, true);
    o.dinero = Math.max(0, Math.min(MAX_DINERO, o.dinero + n));
    mochila.guardar(o);
    mochila.enviar(o, n > 0 ? `¡Recibiste ${n}$ de un admin!` : `Un admin te quitó ${-n}$.`);
    this.anotar(j, `${n > 0 ? 'dio' : 'quitó'} ${Math.abs(n)}$ a ${o.nombre}`);
    return this.responder(j, `${o.nombre} tiene ahora ${o.dinero}$.`);
  }

  darPokemon(j, o, especie, nivel, shiny) {
    const historia = this.juego.historiaDe(o);
    if (!historia?.activa(o)) return this.responder(j, `${o.nombre} no juega la historia con cuenta (los invitados arman su equipo en el editor).`, true);
    const e = esEntero(especie, 1, 4095) ? this.datos?.especie(especie) : null;
    if (!e?.sel) return this.responder(j, 'Esa especie no existe.', true);
    if (!esEntero(nivel, 1, 100)) return this.responder(j, 'El nivel va de 1 a 100.', true);
    if (o.pelea || o.trato) return this.responder(j, `${o.nombre} está ocupado (peleando o intercambiando).`, true);
    if (o.equipo.length >= MAX_EQUIPO && (o.caja?.length ?? 0) >= MAX_CAJA) return this.responder(j, `A ${o.nombre} ya no le caben POKéMON (equipo y caja llenos).`, true);
    const nombre = `${this.datos.nombreEspecie(especie)}${shiny ? ' shiny' : ''}`;
    if (!historia.darPokemon(o, especie, nivel, { shiny })) return this.responder(j, 'No se pudo crear ese POKéMON.', true);
    this.juego.enviar(o, { t: 'aviso', texto: `¡Un admin te regaló un ${nombre} de nivel ${nivel}!` });
    this.anotar(j, `dio ${nombre} nv. ${nivel} a ${o.nombre}`);
    return this.responder(j, `${o.nombre} recibió ${nombre} (nv. ${nivel}).`);
  }

  cambiarTasa(j, tasa) {
    if (!tasaValida(tasa)) return this.responder(j, `La probabilidad va de 1 de 1 (todos shiny) a 1 de ${TASA_MAX}.`, true);
    this.tasaShiny = tasa;
    this.escribir();
    this.anotar(j, `puso los shiny en 1 de ${tasa}`);
    return this.responder(j, `Ahora sale shiny 1 de cada ${tasa} (con el Amuleto Iris, ${unoDe(probShiny(tasa, true))}).`);
  }

  anunciar(j, crudo) {
    const texto = limpiarTexto(crudo, MAX_ANUNCIO);
    if (!texto) return this.responder(j, 'Escribe el aviso.', true);
    this.juego.difundir({ t: 'aviso', texto: `ADMIN: ${texto}` });
    this.anotar(j, `avisó «${texto}»`);
    return this.responder(j, 'Aviso enviado a todos.');
  }
}
