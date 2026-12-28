import { el, boton, dibujoPk, tiposDe, iconoObjeto } from './piezas.js';
import { STATS, calcularStats, describirNaturaleza, ivsValidos, evsValidos, esNaturaleza } from './crecimiento.js';
import { TIPOS } from './reglas.js';

const campos = ['PS', 'Ataque', 'Defensa', 'At. especial', 'Def. especial', 'Velocidad'];

function mostrar(titulo, contenido) {
  const d = el('dialog', 'ficha-lectura');
  d.setAttribute('aria-label', titulo);
  const cabecera = el('div', 'ficha-cabecera');
  cabecera.append(el('strong', null, titulo), boton('Cerrar', () => d.close(), 'boton chico gris'));
  d.append(cabecera, contenido);
  d.addEventListener('keydown', e => e.stopPropagation());
  d.addEventListener('close', () => d.remove(), { once: true });
  d.addEventListener('click', e => { if (e.target === d) d.close(); });
  document.body.append(d);
  d.showModal();
}

export function fichaPokemon(s, datos) {
  const e = datos?.especies?.[s.especie], ficha = el('div', 'ficha-interior');
  if (!e) return el('p', 'ficha-interior', 'Cargando datos. Vuelve a abrir la ficha en unos segundos.');
  const arriba = el('div', 'ficha-arriba'), info = el('div', 'ficha-info');
  const nombre = e.n + (s.shiny ? ' ★' : '') + ' · Nv. ' + s.nivel;
  info.append(el('strong', null, nombre), tiposDe(e.t));
  arriba.append(dibujoPk(s.especie, 'ficha-sprite', s.shiny), info);
  ficha.append(arriba);
  if (!ivsValidos(s.ivs) || !evsValidos(s.evs) || !esNaturaleza(s.naturaleza)) {
    ficha.append(el('p', null, 'No hay estadísticas guardadas para este ejemplar.'));
    return ficha;
  }
  const dato = (nombre, valor, icono) => {
    const fila = el('div', 'ficha-dato');
    fila.append(el('span', null, nombre));
    if (icono) fila.append(icono);
    fila.append(el('b', null, valor));
    info.append(fila);
  };
  dato('Naturaleza', describirNaturaleza(s.naturaleza));
  dato('Habilidad', datos.habilidades[e.h[s.habilidad] || e.h[0]]?.n ?? '—');
  dato('Objeto', s.objeto ? datos.objetos[s.objeto]?.n ?? '—' : 'Ninguno', s.objeto ? iconoObjeto(s.objeto) : null);
  dato('Teratipo', TIPOS[s.tera] ?? '—');
  const stats = calcularStats(e.b, s.nivel, s.ivs, s.evs, s.naturaleza);
  const tabla = el('table', 'ficha-stats'), cab = el('tr');
  for (const t of ['Característica', 'Valor', 'IV', 'EV']) cab.append(el('th', null, t));
  tabla.append(cab);
  STATS.forEach((clave, i) => {
    const fila = el('tr');
    fila.append(el('td', null, campos[i]), el('td', null, stats[clave]),
      el('td', s.ivs[i] === 31 ? 'perfecto' : '', s.ivs[i]), el('td', null, s.evs[i]));
    tabla.append(fila);
  });
  const movs = el('div', 'ficha-movs');
  for (const m of (Array.isArray(s.movimientos) ? s.movimientos : []).slice(0, 4)) movs.append(el('span', null, datos.movimientos[m]?.n ?? '—'));
  ficha.append(tabla, el('strong', null, 'Movimientos'), movs);
  return ficha;
}

export function botonFicha(s, datos) {
  return boton('Ver ficha', () => mostrar('Ficha de Pokémon', fichaPokemon(s, datos())), 'boton chico ver-ficha');
}

export function mostrarPerfil(p, datos) {
  const cuerpo = el('div', 'ficha-interior');
  cuerpo.append(el('strong', null, p.nombre + (p.conectado ? ' · En línea' : ' · Sin conexión')),
    el('div', null, [p.region, p.completa ? 'Historia completa' : 'Capítulo ' + p.cap, p.titulo].filter(Boolean).join(' · ')));
  const cifras = el('div', 'perfil-cifras');
  for (const [titulo, valor] of [['Medallas', p.medallas], ['Vistos', p.vistos], ['Capturados', p.atrapados]]) {
    const cifra = el('div');
    cifra.append(el('strong', null, valor), el('span', null, titulo));
    cifras.append(cifra);
  }
  const equipo = el('div', 'perfil-equipo');
  for (const s of p.equipo.slice(0, 6)) {
    const e = datos.especies[s.especie];
    if (!e) continue;
    const casilla = el('div');
    casilla.append(dibujoPk(s.especie, 'ficha-sprite', s.shiny), el('b', null, e.n + (s.shiny ? ' ★' : '')), el('span', null, 'Nv. ' + s.nivel));
    equipo.append(casilla);
  }
  if (!p.equipo.length) equipo.append(el('span', null, 'Sin Pokémon'));
  cuerpo.append(cifras, el('strong', null, 'Equipo'), equipo);
  mostrar('Perfil de entrenador', cuerpo);
}
