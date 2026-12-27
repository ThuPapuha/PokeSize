// El CASINO y su MONEDERO: comprar FICHAS, las TRAGAPERRAS, la RULETA y los premios. Todo se sortea y se cobra aquí; el
// navegador solo lo dibuja (publico/casino.js). Las fichas van en la cuenta: cuenta.casino = { fichas, regalos: [] }.
//   navegador -> servidor   { t: 'casino', accion: 'maquina' }                   miras una máquina y pulsas A
//                           { accion: 'fichas', k } | { accion: 'tragaperras', apuesta } | { accion: 'ruleta', apuesta, a, k }
//                           { accion: 'premio', i }
//   servidor -> navegador   { t: 'casino', fichas, abrir?, premios?, giro?, ruleta?, nota? }
import crypto from 'node:crypto';
import {
  CASINOS, MAX_FICHAS, VENTA_FICHAS, RODILLOS, RULETA_CASILLAS, APUESTAS_RULETA, maquinaDe, pagoTragaperras, pagoRuleta, apuestaValida,
} from '../publico/casinoReglas.js';
import { MAX_EQUIPO } from './combate/pokemon.mjs';
import { MAX_CAJA } from './historia.mjs';

export const MONEDERO = 'Coin Case';
const PAUSA_MS = 700; // entre jugada y jugada
const pk = (poke, nivel, precio) => ({ poke, nivel, precio }), ob = (obj, precio) => ({ obj, precio });
export const PREMIOS = {
  malvalona: [ob('TM32', 1500), ob('TM29', 3500), ob('TM35', 4000), ob('TM24', 4000), ob('TM13', 4000)],
  azulonaPokemon: [pk('Abra', 9, 180), pk('Clefairy', 8, 500), pk('Dratini', 18, 2800), pk('Scyther', 25, 5500), pk('Porygon', 26, 9999)],
  azulonaMt: [ob('TM23', 3500), ob('TM13', 4000), ob('TM24', 4000), ob('TM35', 4000), ob('TM30', 4500)],
  azulonaObjetos: [ob('Miracle Seed', 1000), ob('Charcoal', 1000), ob('Mystic Water', 1000), ob('Everstone', 1000), ob('Scope Lens', 1600), ob('Destiny Knot', 3000)],
  trigalMt: [ob('TM24', 4000), ob('TM13', 4000), ob('TM35', 4000)],
  trigalPokemon: [pk('Abra', 5, 200), pk('Cubone', 15, 800), pk('Wobbuffet', 15, 1500), pk('Dratini', 15, 2800)],
};

export class Casino {
  // azar(n): un entero de 0 a n - 1 (el de verdad; las pruebas ponen el suyo)
  constructor(juego, datos, { azar = (n) => crypto.randomInt(n) } = {}) {
    Object.assign(this, { juego, datos, azar });
    this.monedero = datos?.idObj(MONEDERO) ?? -1;
  }

  cuenta(j) {
    const c = j.cuenta?.casino, sano = c && typeof c === 'object' ? c : {};
    if (!j.cuenta) return { fichas: 0, regalos: [] };
    if (!Number.isInteger(sano.fichas) || sano.fichas < 0) sano.fichas = 0;
    sano.fichas = Math.min(MAX_FICHAS, sano.fichas);
    if (!Array.isArray(sano.regalos)) sano.regalos = [];
    return (j.cuenta.casino = sano);
  }

  tieneMonedero(j) { return Boolean(this.juego.mochila.activa(j) && j.mochila.has(this.monedero)); }

  sumar(j, n) {
    const c = this.cuenta(j);
    c.fichas = Math.max(0, Math.min(MAX_FICHAS, c.fichas + n));
    this.juego.cuentas?.guardar();
  }

  enviar(j, extra = {}) { this.juego.enviar(j, { t: 'casino', fichas: this.cuenta(j).fichas, ...extra }); }
  dialogo(j, textos) { this.juego.entrenadores.dialogo(j, textos); }

  // Le hablas al NPC i (ya se revisó que está enfrente). true si era del casino
  hablar(j, i) {
    const n = this.juego.npcs.de(this.juego.mapaDe(j))[i]?.n, c = CASINOS[j.mapa];
    if (!n || !c) return false;
    const vende = c.fichas === n.i, premios = c.premios?.[n.i], regala = c.regalan?.[n.i];
    if (!vende && !premios && !regala) return false;
    if (j.pelea) return true;
    if (!this.tieneMonedero(j)) { this.dialogo(j, n.textos); return true; }
    if (vende) this.enviar(j, { abrir: 'fichas' });
    else if (premios) { j.mostrador = { mapa: j.mapa, cual: premios }; this.enviar(j, { abrir: 'premios', premios: this.lista(premios) }); }
    else this.regalo(j, n, regala);
    return true;
  }

  regalo(j, n, cuantas) {
    const c = this.cuenta(j), clave = `${j.mapa}#${n.i}`;
    if (c.regalos.includes(clave)) return this.dialogo(j, ['¡Que tengas suerte con esas FICHAS!']);
    if (c.fichas + cuantas > MAX_FICHAS) return this.dialogo(j, ['¡Tu MONEDERO está lleno!']);
    c.regalos.push(clave);
    this.sumar(j, cuantas);
    this.dialogo(j, [n.textos[0], `¡${j.nombre} recibió ${cuantas} FICHAS!`]);
    return this.enviar(j);
  }

  lista(cual) {
    return PREMIOS[cual].map((p) => {
      const id = p.obj ? this.datos.idObj(p.obj) : this.especie(p.poke);
      const mov = p.obj ? this.datos.reglas.movDeMT.get(id) : undefined;
      return p.obj ? { obj: id, nombre: `${this.datos.objetos[id].n}${mov ? ` (${this.datos.nombreMov(mov)})` : ''}`, precio: p.precio }
        : { poke: id, nombre: this.datos.nombreEspecie(id), nivel: p.nivel, precio: p.precio };
    });
  }

  especie(nombre) { return this.datos.especies.findIndex((e) => e?.sel && e.n === nombre); }

  mensaje(j, m) {
    const c = CASINOS[j.mapa];
    if (!c || j.pelea || j.trato) return this.juego.error(j, 'casino', 'Eso solo se puede hacer dentro del CASINO.');
    if (m.accion === 'maquina') {
      const q = maquinaDe(this.juego.mapaDe(j), j.x, j.y, j.dir);
      if (!q) return undefined;
      return this.tieneMonedero(j) ? this.enviar(j, { abrir: q.juego }) : this.dialogo(j, q.textos);
    }
    if (!this.tieneMonedero(j)) return this.juego.error(j, 'casino', 'Necesitas un MONEDERO.');
    if (m.accion === 'fichas' && c.fichas) return this.comprar(j, VENTA_FICHAS[m.k]);
    if (m.accion === 'premio' && c.premios) return this.premio(j, m);
    if (!c.fichas || !['tragaperras', 'ruleta'].includes(m.accion)) return this.juego.error(j, 'mensaje_malo', 'Aquí no se puede hacer eso.');
    const valida = m.accion === 'ruleta' ? APUESTAS_RULETA.includes(m.apuesta) && apuestaValida(m.a, m.k) : [1, 2, 3].includes(m.apuesta);
    if (!valida) return this.juego.error(j, 'mensaje_malo', 'Esa apuesta no vale.');
    if (j.casinoListo > Date.now()) return undefined;
    if (this.cuenta(j).fichas < m.apuesta) return this.enviar(j, { nota: 'No te alcanzan las FICHAS. Se compran en el mostrador.' });
    j.casinoListo = Date.now() + PAUSA_MS;
    if (m.accion === 'ruleta') {
      const sale = this.azar(RULETA_CASILLAS), gana = pagoRuleta(sale, m.a, m.k, m.apuesta);
      this.sumar(j, gana - m.apuesta);
      return this.enviar(j, { ruleta: { sale, gana } });
    }
    const paradas = RODILLOS.map((r) => this.azar(r.length)), r = pagoTragaperras(paradas, m.apuesta);
    this.sumar(j, r.gana - m.apuesta);
    return this.enviar(j, { giro: { paradas, ...r } });
  }

  comprar(j, venta) {
    if (!venta) return this.juego.error(j, 'mensaje_malo', 'Esa compra no vale.');
    const [fichas, precio] = venta;
    if (this.cuenta(j).fichas + fichas > MAX_FICHAS) return this.enviar(j, { nota: '¡Tu MONEDERO está lleno!' });
    if (j.dinero < precio) return this.enviar(j, { nota: 'No tienes suficiente dinero.' });
    this.juego.mochila.cobrar(j, precio);
    this.sumar(j, fichas);
    return this.enviar(j, { nota: `¡Aquí tienes tus ${fichas} FICHAS!` });
  }

  premio(j, m) {
    const p = j.mostrador?.mapa === j.mapa && Number.isInteger(m.i) ? PREMIOS[j.mostrador.cual][m.i] : null; // los del último mostrador
    if (!p) return this.juego.error(j, 'mensaje_malo', 'Ese premio no está.');
    if (this.cuenta(j).fichas < p.precio) return this.enviar(j, { nota: 'No te alcanzan las FICHAS.' });
    if (p.poke) {
      if (j.equipo.length >= MAX_EQUIPO && (j.caja ?? []).length >= MAX_CAJA) return this.enviar(j, { nota: 'Tu equipo y tu caja están llenos.' });
      if (!this.juego.historiaDe(j).darPokemon(j, this.especie(p.poke), p.nivel)) return this.enviar(j, { nota: 'Ese premio se agotó.' });
    } else {
      const id = this.datos.idObj(p.obj);
      if (this.datos.reglas.movDeMT.has(id) && j.mochila.has(id)) return this.enviar(j, { nota: 'Esa MT ya la tienes (no se gastan).' });
      if (!this.juego.mochila.regalar(j, id, 1)) return this.enviar(j, { nota: 'No te cabe en la mochila.' });
    }
    this.sumar(j, -p.precio);
    return this.enviar(j, { nota: '¡Aquí tienes tu premio!' });
  }
}
