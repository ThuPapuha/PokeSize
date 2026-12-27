import { botonPlegar } from './ventanas.js';
// Piezas de las ventanas (estilo.css): la barra de título, los iconos, la barra de PS, las insignias de tipo, la
// casilla de un Pokémon y la barra de un movimiento. Las usan el equipo (equipo.js), la barra de equipo (hud.js)
// y los menús (menus.js). Todo se arma con nodos y textContent: nunca se mete HTML.
// Los colores y medidas que cambian se ponen por código (style.setProperty): la página no admite estilos en línea.
import { TIPOS, limpiarMote } from './reglas.js';
import { COLOR_TIPO, ICONOS } from './combate.js';
import { calcularStats, ivsValidos, evsValidos, esNaturaleza } from './crecimiento.js';

const ICONOS_PK_POR_FILA = 32; // datos/combate/iconos.png: 32 por fila, de 32x32, en el orden de las especies
const entero = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
export const ESTADOS_PK = { par: 'PAR', que: 'QUE', ven: 'ENV', tox: 'ENV', dor: 'DOR', con: 'CON' };
const CLASE_MOV = [['FÍS', ''], ['ESP', ' especial'], ['EST', ' estado']];

export function el(tag, clase, contenido) {
  const e = document.createElement(tag);
  if (clase) e.className = clase;
  if (contenido !== undefined) e.textContent = contenido;
  return e;
}

export function boton(contenido, alClic, clase = 'boton') {
  const b = el('button', clase, contenido);
  b.type = 'button';
  if (alClic) b.addEventListener('click', alClic);
  return b;
}

// La barra de arriba de una ventana: la Poké Ball, el título, un dato (opcional) y la X

export function barraVentana(titulo, alCerrar, dato = '') {
  const barra = el('div', 'barra-ventana');
  const bola = el('span', 'bola');
  bola.setAttribute('aria-hidden', 'true');
  barra.append(bola, el('h2', null, titulo));
  if (dato) barra.append(el('span', 'dato', dato));
  barra.append(botonPlegar(titulo));
  if (alCerrar) {
    const x = boton('×', alCerrar, 'x');
    x.title = 'Cerrar (Esc)';
    x.setAttribute('aria-label', 'Cerrar');
    barra.append(x);
  }
  return barra;
}

// El icono de una especie (un trozo de la hoja de iconos; si es shiny, de la de los shiny: iconos-shiny.png)
export function iconoPk(especie, shiny = false) {
  const i = el('span', shiny === true ? 'icono-pk shiny' : 'icono-pk');
  const sp = entero(especie, 1, 4095) ? especie : 0;
  i.style.setProperty('--cx', String(sp % ICONOS_PK_POR_FILA));
  i.style.setProperty('--cy', String(Math.floor(sp / ICONOS_PK_POR_FILA)));
  i.setAttribute('aria-hidden', 'true');
  return i;
}

// El icono de un objeto, en un lienzo de 24x24 (la hoja se carga una sola vez)
let hojaObjetos = null;
const esperan = [];
export function iconoObjeto(id, clase = 'icono-obj') {
  const c = el('canvas', clase);
  c.width = ICONOS.tam; c.height = ICONOS.tam;
  c.setAttribute('aria-hidden', 'true');
  const pintar = () => {
    const t = ICONOS.tam, g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.drawImage(hojaObjetos, (id % ICONOS.porFila) * t, Math.floor(id / ICONOS.porFila) * t, t, t, 0, 0, t, t);
  };
  if (!hojaObjetos) {
    hojaObjetos = new Image();
    hojaObjetos.onload = () => { for (const f of esperan.splice(0)) f(); };
    hojaObjetos.src = ICONOS.ruta;
  }
  if (hojaObjetos.complete && hojaObjetos.naturalWidth) pintar(); else esperan.push(pintar);
  return c;
}

// El dibujo de frente de una especie (datos/pokemon/<especie>.png: 64x64 de frente y 64x64 de espaldas; los shiny,
// con sus colores, en datos/pokemon-shiny/)
export function dibujoPk(especie, clase = 'dibujo-pk', shiny = false) {
  const c = el('canvas', clase);
  c.width = 64; c.height = 64;
  c.setAttribute('aria-hidden', 'true');
  const img = new Image();
  img.onload = () => { const g = c.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(img, 0, 0, 64, 64, 0, 0, 64, 64); };
  img.src = `/datos/pokemon${shiny === true ? '-shiny' : ''}/${especie}.png`;
  return c;
}

// La estrellita roja de los POKéMON shiny (junto al nombre, como en la ficha de los juegos); null si no es shiny
export function marcaShiny(set) {
  if (set?.shiny !== true) return null;
  const m = el('span', 'marca-shiny', '★');
  m.title = 'Shiny';
  m.setAttribute('aria-label', 'shiny');
  return m;
}

export function insigniaTipo(t, texto = null) {
  const x = el('span', 'tipo', texto ?? TIPOS[t] ?? '???');
  if (COLOR_TIPO[t]) x.style.background = COLOR_TIPO[t];
  return x;
}

export function tiposDe(lista) {
  const d = el('div', 'tipos');
  for (const t of new Set(Array.isArray(lista) ? lista : [])) if (entero(t, 0, 18)) d.append(insigniaTipo(t));
  return d;
}

// Una barra que se llena (PS, experiencia, características): `parte` de 0 a 1
export function barra(clase, parte) {
  const b = el('div', clase), r = el('span');
  r.style.width = `${Math.max(0, Math.min(100, Math.round(parte * 100)))}%`;
  b.append(r);
  return b;
}

export function barraPs(ps, max) {
  const parte = max > 0 ? ps / max : 0;
  const b = barra(`ps${parte <= 0.2 ? ' baja' : parte <= 0.5 ? ' media' : ''}`, ps > 0 ? Math.max(0.03, parte) : 0);
  b.setAttribute('role', 'img');
  b.setAttribute('aria-label', `PS ${ps} de ${max}`);
  return b;
}

// Los PS de un set: [los que le quedan, los máximos] (sin datos de su especie: null)
export function psDe(set, especie) {
  if (!Array.isArray(especie?.b) || especie.b.length < 6 || !entero(set?.nivel, 1, 100)) return null;
  const max = calcularStats(especie.b, set.nivel, ivsValidos(set.ivs) ? set.ivs : undefined, evsValidos(set.evs) ? set.evs : undefined,
    esNaturaleza(set.naturaleza) ? set.naturaleza : 0).ps;
  return [entero(set.ps, 0, 999) ? Math.min(set.ps, max) : max, max];
}

export function insigniaEstado(set, ps) {
  if (ps === 0) return el('span', 'estado-pk deb', 'DEB');
  return ESTADOS_PK[set?.estado] ? el('span', `estado-pk ${set.estado}`, ESTADOS_PK[set.estado]) : null;
}

// Su mote o, si no tiene, el nombre de su especie
export const nombrePk = (set, especie) => limpiarMote(set?.mote) || (typeof especie?.n === 'string' ? especie.n.slice(0, 24) : '???');

// La casilla de un Pokémon (como en la pantalla de equipo del juego): icono, nombre, nivel, PS y lo que lleva
export function ranura(set, especie, { elegida = false, alClic = null } = {}) {
  const r = boton('', alClic, `ranura${elegida ? ' elegida' : ''}`);
  const ps = psDe(set, especie);
  if (ps?.[0] === 0) r.classList.add('debilitado');
  const nombre = nombrePk(set, especie);
  const n = el('span', 'nombre', nombre);
  const brilla = marcaShiny(set);
  if (brilla) n.append(brilla);
  r.append(iconoPk(set.especie, set.shiny), n, el('span', 'nv', `Nv.${set.nivel}`));
  if (entero(set.objeto, 1, 4095)) r.append(iconoObjeto(set.objeto, 'lleva'));
  const linea = el('span', 'linea-ps');
  const estado = insigniaEstado(set, ps?.[0]);
  if (estado) linea.append(estado); else linea.append(el('span', 'letra-ps', 'PS'));
  if (ps) linea.append(barraPs(ps[0], ps[1]), el('span', 'cifra', `${ps[0]}/${ps[1]}`));
  r.append(linea);
  r.setAttribute('aria-label', `${nombre}${set.shiny === true ? ' shiny' : ''}, nivel ${set.nivel}${ps ? `, ${ps[0]} de ${ps[1]} PS` : ''}`);
  return r;
}

// La barra de un movimiento: su clase (físico, especial o de estado), nombre, de dónde sale (nivel o MT) y sus
// números. Con alClic es un botón.
// alMirar(mov): al pasarle el ratón o el foco (para enseñar su ficha); su descripción también va de globo
export function barraMov(mov, { origen = '', alClic = null, clase = '', alMirar = null } = {}) {
  const b = alClic ? boton('', alClic, `mov${clase}`) : el('div', `mov${clase}`);
  if (typeof mov?.d === 'string' && mov.d) b.title = mov.d.replace(/\s+/g, ' ').slice(0, 160);
  if (alMirar) for (const ev of ['mouseenter', 'focus']) b.addEventListener(ev, () => alMirar(mov));
  const t = entero(mov?.t, 0, 18) ? mov.t : 0;
  b.style.setProperty('--color-tipo', COLOR_TIPO[t] ?? '#888');
  const [corta, extra] = CLASE_MOV[mov?.c] ?? CLASE_MOV[0];
  const nombre = typeof mov?.n === 'string' ? mov.n.slice(0, 24) : '???';
  const potencia = entero(mov?.p, 2, 999) ? String(mov.p) : '—', precision = entero(mov?.a, 1, 100) ? String(mov.a) : '—';
  b.append(el('span', `clase${extra}`, corta), el('span', 'nombre', nombre), el('span', 'origen', origen),
    el('span', 'cifras', `${TIPOS[t]} · Pot ${potencia} · Pre ${precision} · PP ${mov?.ppTexto ?? (entero(mov?.pp, 1, 99) ? mov.pp : '—')}`));
  return b;
}
