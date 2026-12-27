// La ventana de la GUARDERÍA (se abre desde la Caja de tu equipo): los dos POKéMON que dejaste, cómo se llevan y los
// HUEVOS que esperan a que camines. Las reglas están en el servidor (servidor/crianza.mjs).
import { el, boton, dibujoPk, iconoPk, iconoObjeto, marcaShiny, barra } from './piezas.js';
import { limpiarMote } from './reglas.js';

const HUEVO = 889; // Huevo Misterioso (el icono)
const entero = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
const esSet = (s) => Boolean(s) && typeof s === 'object' && entero(s.especie, 1, 4095) && entero(s.nivel, 1, 100);

// Lo que dice la ROM de un huevo según lo que le falta
export function comoVa(faltan) {
  if (faltan <= 5 * 128) return '¡Se oyen ruidos! ¡Está a punto de abrirse!';
  if (faltan <= 10 * 128) return 'Se mueve de vez en cuando. Pronto se abrirá.';
  if (faltan <= 40 * 128) return '¿Qué saldrá de aquí? Aún le falta un poco.';
  return 'Parece que tardará mucho en abrirse.';
}

export class PanelGuarderia {
  // equipo(), caja(): los tuyos (para elegir a quién dejar); nombre(especie)
  constructor({ enviar, equipo, caja, nombre }) { Object.assign(this, { enviar, equipo, caja, nombre, estado: null }); }

  recibir(m) {
    this.estado = {
      padres: [0, 1].map((k) => (esSet(m.padres?.[k]) ? m.padres[k] : null)), max: entero(m.max, 1, 20) ? m.max : 5,
      huevos: (Array.isArray(m.huevos) ? m.huevos : []).filter((h) => entero(h?.total, 1, 1e6) && entero(h.faltan, 0, h.total)).slice(0, 20),
      texto: typeof m.texto === 'string' ? m.texto.slice(0, 160) : '',
    };
  }

  pintar(c) {
    const e = this.estado;
    if (!e) { c.append(el('p', 'vacio', 'Buscando a tus POKéMON…')); return; }
    const pareja = el('div', 'pareja');
    e.padres.forEach((s, k) => pareja.append(this.padre(s, k)));
    c.append(pareja, el('p', 'nota', e.texto));
    c.append(el('h3', 'titulo-seccion', `Huevos (${e.huevos.length} de ${e.max})`));
    if (!e.huevos.length) c.append(el('p', 'vacio', 'Aquí aparecen los HUEVOS. Mientras haya una pareja que se lleve bien, puede salir uno cada 256 pasos.'));
    for (const h of e.huevos) {
      const fila = el('div', 'fila-huevo'), datos = el('div');
      datos.append(el('p', null, comoVa(h.faltan)), barra('barra-huevo', (h.total - h.faltan) / h.total), el('small', null, `Faltan ${h.faltan} pasos`));
      fila.append(iconoObjeto(HUEVO), datos);
      c.append(fila);
    }
    if (e.padres.includes(null)) {
      this.elegir(c, 'Dejar uno de tu equipo', this.equipo(), 'equipo');
      this.elegir(c, 'Dejar uno de tu caja', this.caja(), 'caja');
    }
  }

  padre(s, k) {
    const t = el('div', `padre${s ? '' : ' libre'}`);
    if (!s) { t.append(el('p', 'vacio', 'Lugar libre')); return t; }
    const quien = el('p', 'quien', `${limpiarMote(s.mote) || this.nombre(s.especie)} ${s.genero === '♂' || s.genero === '♀' ? s.genero : ''} Nv. ${s.nivel}`), brilla = marcaShiny(s);
    if (brilla) quien.append(brilla);
    t.append(dibujoPk(s.especie, 'dibujo-pk', s.shiny === true), quien, boton('Sacar', () => this.enviar({ t: 'guarderia', accion: 'sacar', k })));
    return t;
  }

  elegir(c, titulo, lista, de) {
    if (!lista.length) return;
    const fila = el('div', 'rejilla-pk');
    lista.forEach((s, i) => {
      const b = boton('', () => this.enviar({ t: 'guarderia', accion: 'dejar', de, i }), 'celda-caja');
      b.title = `Dejar a ${limpiarMote(s.mote) || this.nombre(s.especie)} (Nv. ${s.nivel})`;
      b.setAttribute('aria-label', b.title);
      b.append(iconoPk(s.especie, s.shiny === true));
      fila.append(b);
    });
    c.append(el('h3', 'titulo-seccion', titulo), fila);
  }
}
