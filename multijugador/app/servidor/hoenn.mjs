// Las escenas y las barreras son individuales. Nunca se mutan las casillas del mapa compartido.
import { puedePelear } from './combate/pokemon.mjs';

const VILLA = '0.9', RUTA = '0.16';
const dentro = (x, y) => x >= 7 && x <= 11 && y >= 14 && y <= 17;

export class EventosHoenn {
  constructor(historia) { this.h = historia; }

  rescate(j) {
    return j.mapa === RUTA && this.h.activa(j) && this.h.hecho(j, 'vecino') && !this.h.hecho(j, 'rescate');
  }

  // Una partida anterior pudo guardarse al otro lado del cierre o lejos de la bolsa.
  // Solo se corrige la posición al entrar. Se conserva el inicial ya elegido.
  reanudar(j) {
    const h = this.h, m = h.juego.mapaDe(j);
    if (!h.activa(j) || !m || m.region !== 'hoenn') return null;
    const pendiente = h.actuales(j)[0]?.id;
    if (pendiente === 'rescate' || (pendiente === 'bolsa' && j.mapa === RUTA)) {
      if (!puedePelear(j.equipo) && pendiente === 'rescate') h.juego.mochila?.curar(j);
      if (j.mapa !== RUTA || !dentro(j.x, j.y) || h.juego.npcs.en(m,j.x,j.y,j))
        return { mapa: h.juego.mapas.get(RUTA), x: 10, y: 17, dir: 2 };
    }
    if (pendiente === 'mudanza') {
      j.escena = { id: 'camioneta', mapa: VILLA };
      return { mapa: h.juego.mapas.get(VILLA), x: 4, y: 10, dir: 4 };
    }
    // Un lugar que ahora está cerrado (o sin salida): se aparece en el último Centro abierto, no al principio.
    if (!h.conectado(j, m)) {
      const c = h.juego.mochila?.ultimoCentro(j), mc = c && h.juego.mapas.get(c.mapa);
      if (mc) return { mapa: mc, x: c.x, y: c.y, dir: c.dir ?? 2 };
      return { mapa: h.juego.mapas.get(VILLA), x: 4, y: 10, dir: 4 };
    }
    return null;
  }

  enEscena(j) {
    if (!this.h.activa(j)) return false;
    const espera = j.historiaEspera;
    return j.escena?.mapa === j.mapa || this.h.cine?.activa(j) === true || Boolean(j.pelea?.historia)
      || (espera?.mapa === j.mapa && espera.hasta > Date.now() && espera.tipo === 'pelea');
  }

  llegada(j) {
    if (!this.rescate(j)) return;
    if (this.h.hecho(j, 'bolsa')) return this.h.empezarPaso(j, this.h.pasos.get('rescate'));
    this.h.dialogo(j, ['¡Socorro! ¡Ayuda!', ...this.h.pasos.get('bolsa').texto]);
  }

  frenar(j, texto) {
    if (!j.avisoHoenn || j.avisoHoenn < Date.now()) {
      j.avisoHoenn = Date.now() + 2500;
      this.h.dialogo(j, [texto]);
    }
    return true;
  }

  // Validar la casilla final (también el aterrizaje de los saltos), antes de pisarla.
  bloquea(j, x, y) {
    const h = this.h;
    if (!h.activa(j)) return false;
    if (h.cine?.libre(j) && h.cine.en(j, x, y)) return false; // ahí empieza una escena: que la pise
    if (this.rescate(j)) {
      if (h.hecho(j, 'bolsa') && !j.pelea && puedePelear(j.equipo)) {
        h.empezarPaso(j, h.pasos.get('rescate'));
        return true;
      }
      // Se entra por (10,19) u (11,19). Dejar avanzar desde el borde, sin poder volver atrás.
      if (!dentro(x,y) && !(y >= 18 && y < j.y && (x === 10 || x === 11)))
        return this.frenar(j, 'PROF. ABEDUL: Pe-pero… ¡¿adónde vas?! ¡¡¡No me dejes así!!! ¡Busca en mi BOLSA!');
    }
    if (j.mapa === VILLA && y < 2 && !h.hecho(j,'vecino'))
      return this.frenar(j, '¡Si caminas entre la hierba, te darás de bruces con POKéMON salvajes! ' + h.actuales(j)[0]?.objetivo);
    if (j.mapa === VILLA && y < 2 && h.hecho(j,'pokedex') && !h.hecho(j,'deportivas')) {
      h.empezarPaso(j,h.pasos.get('deportivas'));
      return true;
    }
    if (j.mapa === '0.0' && x <= 8 && j.x > 8 && !h.hecho(j,'ralts'))
      return this.frenar(j, h.hecho(j,'norman') ? 'BLASCO te espera en la hierba de la RUTA 102.' : '¡Hola, caracola! Ve a visitar el GIMNASIO de PETALIA. Está ahí mismo.');
    return false;
  }

  reloj(j) {
    if (!this.h.activa(j) || j.mapa !== '1.1' || j.x !== 5 || j.y !== 2 || j.dir !== 2 || j.pelea) return;
    if (this.h.actuales(j)[0]?.id === 'reloj') this.h.empezarPaso(j, this.h.pasos.get('reloj'));
    else this.h.dialogo(j, ['El reloj de PAPÁ marca las {HORA}.']);
  }
}
