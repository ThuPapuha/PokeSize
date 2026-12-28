// La ISLA COLISEO en el navegador (servidor/coliseo.mjs decide todo; aquí solo se enseña y se pide):
// - PanelColiseo: la ventana del torneo (tecla J): la llave en vivo (con «Mirar» en las peleas que se juegan), la
//   inscripción con las reglas y tu equipo, organizar uno (en la isla) y el SALÓN de campeones.
// - Espectaculo: lo que sale encima del juego: los anuncios del torneo (arriba, para todo el servidor), la entrada de
//   los finalistas, la pantalla del campeón con su trofeo y confeti, y las gradas en la ventana de las peleas del torneo.
// Todo se arma con nodos y textContent; lo que cambia de cada elemento va con style.setProperty (nada de estilos en línea).
import { el, boton, iconoPk, iconoObjeto, dibujoPk } from './piezas.js';

export const ICONO_COLISEO = 226; // la corona de laurel (un objeto de la ROM) en el botón y los anuncios
export const NOMBRES_RINGS = ['GRAN RING', 'RING ZAFIRO', 'RING AMATISTA', 'RING JADE', 'RING ÁMBAR'];
const REGIONES = { hoenn: 'Hoenn', kanto: 'Kanto', johto: 'Johto' };
const ESTADOS = ['inscripcion', 'jugando', 'fin'];
const PARTIDAS = ['espera', 'llamado', 'peleando', 'hecho'];
const WO = ['libre', 'ausente', 'empate'];
const entero = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
const texto = (v, n = 40) => (typeof v === 'string' ? v.slice(0, n) : '');
const nombre = (v) => (typeof v === 'string' ? v.replace(/[^\p{L}\p{N} _.-]/gu, '').slice(0, 16) : '');
const indiceO = (v, n) => (entero(v, 0, n - 1) ? v : null);

// ------------------------------------------------------------ lo que llega del servidor, revisado

// La apariencia de alguien (la revisa del todo quien la dibuja: retratoDe en juego.js)
const apariencia = (x) => ({
  personaje: texto(x?.personaje, 40), colores: x?.colores && typeof x.colores === 'object' && !Array.isArray(x.colores) ? x.colores : {},
  partes: x?.partes && typeof x.partes === 'object' && !Array.isArray(x.partes) ? x.partes : null,
});
const equipoCorto = (l) => (Array.isArray(l) ? l : []).slice(0, 6)
  .filter((s) => entero(s?.especie, 1, 4095)).map((s) => ({ especie: s.especie, shiny: s.shiny === true }));
const region = (r) => (Object.hasOwn(REGIONES, r) ? r : null);

export function limpiarFicha(x) {
  const n = nombre(x?.nombre);
  if (!n) return null;
  return { nombre: n, ...apariencia(x), region: region(x?.region), equipo: equipoCorto(x?.equipo), victorias: entero(x?.victorias, 0, 99) ? x.victorias : 0 };
}

export function limpiarTorneo(t) {
  if (!t || typeof t !== 'object' || !ESTADOS.includes(t.estado)) return null;
  const inscritos = (Array.isArray(t.inscritos) ? t.inscritos : []).slice(0, 16).map((x) => {
    const f = limpiarFicha(x);
    return f ? { ...f, conectado: x.conectado !== false } : null;
  });
  if (inscritos.some((x) => !x)) return null;
  const n = inscritos.length;
  const rondas = (Array.isArray(t.rondas) ? t.rondas : []).slice(0, 4).map((ro) => (Array.isArray(ro) ? ro : []).slice(0, 8).map((p) => ({
    a: indiceO(p?.a, n), b: indiceO(p?.b, n), ganador: indiceO(p?.ganador, n), estado: PARTIDAS.includes(p?.estado) ? p.estado : 'espera',
    ring: indiceO(p?.ring, NOMBRES_RINGS.length), wo: WO.includes(p?.wo) ? p.wo : null, mirando: entero(p?.mirando, 0, 999) ? p.mirando : 0,
  })));
  return {
    id: entero(t.id, 1, 2 ** 31) ? t.id : 0, estado: t.estado, tam: [4, 8, 16].includes(t.tam) ? t.tam : 8,
    nivel: [50, 100].includes(t.nivel) ? t.nivel : 50, limite: [3, 4, 6].includes(t.limite) ? t.limite : 3,
    ronda: entero(t.ronda, -1, 9) ? t.ronda : -1, organiza: nombre(t.organiza) || null, campeon: indiceO(t.campeon, n),
    inscritos, rondas, nombresRondas: rondas.map((_, r) => texto(t.nombresRondas?.[r], 24) || `RONDA ${r + 1}`),
  };
}

export function limpiarSalon(l) {
  return (Array.isArray(l) ? l : []).slice(0, 30).map((e) => {
    const f = limpiarFicha(e);
    if (!f) return null;
    return {
      ...f, fecha: Number.isFinite(e.fecha) ? e.fecha : 0, jugadores: entero(e.jugadores, 2, 16) ? e.jugadores : 2,
      nivel: [50, 100].includes(e.nivel) ? e.nivel : 50, subcampeon: nombre(e.subcampeon) || null,
    };
  }).filter(Boolean);
}

export function limpiarColiseo(m) {
  const yo = m?.yo ?? {};
  return {
    ranking: (Array.isArray(m?.ranking) ? m.ranking : []).slice(0, 30)
      .filter(x => nombre(x?.nombre) && entero(x.titulos, 1, 1e9))
      .map(x => ({ nombre: nombre(x.nombre), titulos: x.titulos })),
    torneo: limpiarTorneo(m?.torneo), salon: limpiarSalon(m?.salon),
    yo: { inscrito: entero(yo.inscrito, 0, 15) ? yo.inscrito : -1, organiza: yo.organiza === true, enIsla: yo.enIsla === true, admin: yo.admin === true },
  };
}

// ------------------------------------------------------------ dibujos

// Alguien de cuerpo entero (16x32 del juego): cuadro 0 de frente, 1 de espaldas, 2 de lado
function figura(retrato, p, cuadro = 0, clase = 'figura-coliseo', voltear = false) {
  const c = el('canvas', clase);
  c.width = 16; c.height = 32;
  c.setAttribute('aria-hidden', 'true');
  const r = retrato?.(p);
  if (r?.img) {
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    if (voltear) { g.translate(16, 0); g.scale(-1, 1); }
    try { g.drawImage(r.img, cuadro * 16, r.sy, 16, 32, 0, 0, 16, 32); } catch { /* sin dibujo */ }
  }
  return c;
}

// Ilustración del entrenador si existe. Para avatares personalizados,
// recortamos el propio sprite compuesto con sus colores y accesorios.
function retratoVS(retrato, p, lado) {
  const caja = el('div', 'retrato-vs ' + lado);
  const c = el('canvas');
  c.width = c.height = 40;
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  const r = retrato?.(p);
  if (r?.foto) {
    const { img, x, y, pokemon } = r.foto;
    if ((p.personaje === 'chico') === (lado === 'der')) { g.translate(40, 0); g.scale(-1, 1); }
    if (pokemon) g.drawImage(img, x + 13, y + 12, 40, 40, 0, 0, 40, 40);
    else g.drawImage(img, x + 16, y + 5, 32, 32, 0, 0, 40, 40);
  } else if (r?.img) {
    const mini = figura(retrato, p);
    const rgba = mini.getContext('2d').getImageData(0, 0, 16, 32).data;
    const y = Math.max(0, Math.floor(rgba.findIndex((v, i) => i % 4 === 3 && v) / 64) - 1);
    g.drawImage(mini, 0, y, 16, 16, 0, 0, 40, 40);
  }
  caja.append(c);
  return caja;
}

const pkChico = (s) => { const i = iconoPk(s.especie, s.shiny); i.classList.add('pk-chico'); return i; };

// El trofeo del coliseo: una copa de oro dibujada pixel por pixel (32x40), con su borde, brillo, estrella y pedestal
export function dibujarTrofeo(c) {
  const W = 32, H = 40, cx = 16;
  c.width = W; c.height = H;
  const px = Array.from({ length: H }, () => Array(W).fill(null));
  const COL = { o: '#4a2c06', d: '#b8780c', g: '#eab028', l: '#f8d860', w: '#fffbe0', b: '#5a3418', m: '#7a4a24', p: '#d8dce8', q: '#9ca4bc' };
  const pon = (x, y, k) => { if (x >= 0 && x < W && y >= 0 && y < H) px[y][x] = k; };
  const sombreado = (t) => (t < 0.12 ? 'l' : t < 0.26 ? 'w' : t < 0.4 ? 'l' : t < 0.72 ? 'g' : 'd');
  const fila = (y, x0, x1, fn) => { for (let x = x0; x <= x1; x++) pon(x, y, fn((x - x0) / Math.max(1, x1 - x0))); };
  // asas: dos aros a los lados del tazón
  for (const lado of [-1, 1]) {
    const hx = cx + lado * 12;
    for (let a = 0; a < 64; a++) {
      const ang = (a / 64) * Math.PI * 2, r = 4.2;
      const x = Math.round(hx + Math.cos(ang) * r), y = Math.round(10 + Math.sin(ang) * r);
      if ((x - cx) * lado > 9) { pon(x, y, 'g'); pon(x, y + 1, 'd'); }
    }
  }
  // tazón: ancho arriba, se cierra hacia el tallo
  for (let y = 4; y <= 19; y++) {
    const hw = Math.round(3 + 9 * Math.sqrt(Math.max(0, 1 - ((y - 4) / 16) ** 2)));
    fila(y, cx - hw, cx + hw - 1, sombreado);
  }
  fila(3, cx - 12, cx + 11, () => 'l'); // el borde de arriba
  fila(4, cx - 12, cx + 11, (t) => (t < 0.5 ? 'w' : 'l'));
  // la estrella del frente
  for (const [x, y] of [[0, -2], [0, -1], [-2, 0], [-1, 0], [0, 0], [1, 0], [2, 0], [-1, 1], [0, 1], [1, 1], [-1, 2], [1, 2]]) pon(cx + x - 1, 10 + y, y === 0 ? 'w' : 'l');
  // tallo con su nudo, la base y el pedestal con la placa
  for (let y = 20; y <= 26; y++) { const hw = y === 23 ? 3 : 2; fila(y, cx - hw, cx + hw - 1, sombreado); }
  for (let y = 27; y <= 29; y++) fila(y, cx - 7 - (y - 27), cx + 6 + (y - 27), sombreado);
  for (let y = 30; y <= 36; y++) fila(y, cx - 10, cx + 9, (t) => (t < 0.1 ? 'm' : 'b'));
  for (let y = 32; y <= 34; y++) fila(y, cx - 6, cx + 5, (t) => (y === 32 || t < 0.15 ? 'p' : 'q'));
  // el borde oscuro alrededor de todo
  const lleno = (x, y) => x >= 0 && x < W && y >= 0 && y < H && px[y][x] && px[y][x] !== 'o';
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!px[y][x] && (lleno(x - 1, y) || lleno(x + 1, y) || lleno(x, y - 1) || lleno(x, y + 1))) px[y][x] = 'o';
  }
  const g = c.getContext('2d');
  g.clearRect(0, 0, W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (px[y][x]) { g.fillStyle = COL[px[y][x]]; g.fillRect(x, y, 1, 1); }
  return c;
}

const fecha = (t) => { try { return new Date(t).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' }); } catch { return ''; } };

// ------------------------------------------------------------ la ventana del torneo (tecla J)

export class PanelColiseo {
  // enviar(msg); sonido; equipo(): tu equipo; nombreEspecie(sp); retrato(p): { img, sy } de alguien; repintar(); nota(t, error)
  constructor({ enviar, sonido, equipo, nombreEspecie, retrato, repintar, nota }) {
    Object.assign(this, { enviar, sonido, equipo, nombreEspecie, retrato, repintar, nota });
    this.estado = null;
    this.pestana = 'torneo';
    this.reglas = { tam: 8, nivel: 50, limite: 3 };
    this.elegidos = null;
  }

  recibir(m) {
    const antes = this.estado?.torneo;
    this.estado = limpiarColiseo(m);
    if (antes?.id !== this.estado.torneo?.id) this.pestana = 'torneo';
    const t = this.estado.torneo;
    if (t && antes?.id !== t.id) this.elegidos = null; // otro torneo: se vuelve a elegir
    return true;
  }

  pintar(c) {
    const raiz = el('div', 'coliseo');
    const t = this.estado?.torneo;
    const ir = (id, texto) => {
      const b = boton(texto, () => {
        this.pestana = id;
        c.scrollTop = 0;
        this.repintar();
      }, 'boton ir-torneo ' + id);
      if (id === 'torneo') b.prepend(iconoObjeto(ICONO_COLISEO));
      if (id === 'salon') b.prepend(dibujarTrofeo(el('canvas')));
      if (id === 'llaves') b.prepend(iconoObjeto(747));
      return b;
    };
    if (!this.estado) raiz.append(el('p', 'vacio-coliseo', 'Cargando el torneo…'));
    else if (this.pestana === 'salon') {
      raiz.append(ir('torneo', 'Volver al torneo'), el('h3', 'titulo-seccion', 'Salón de la Fama'));
      this.pintarSalon(raiz);
    } else if (this.pestana === 'llaves' && t?.rondas.length) {
      raiz.append(ir('torneo', 'Volver al torneo'), el('h3', 'titulo-seccion', 'Llaves'));
      this.pintarLlave(raiz, t);
    } else {
      const r = t?.ronda, ro = t?.rondas[r] ?? [];
      const k = ro.findIndex(p => p.estado === 'peleando');
      const actual = k >= 0 ? k : ro.findIndex(p => p.estado === 'llamado');
      const p = ro[actual];
      if (t?.estado === 'jugando' && p && p.a !== null && p.b !== null) {
        const banda = el('header', 'cabeza-torneo');
        banda.append(dibujarTrofeo(el('canvas','trofeo-chico')), el('h3',null,t.nombresRondas[r]),
          el('span', k >= 0 ? 'en-vivo' : 'al-ring', k >= 0 ? 'EN VIVO' : 'LLAMADA'));
        raiz.append(banda);
        const vs = el('div', 'duelo');
        for (const [i, lado] of [[p.a, 'izq'], [p.b, 'der']]) {
          const x = t.inscritos[i], f = el('div', 'rival-isla');
          f.append(retratoVS(this.retrato, x, lado), el('strong', null, x.nombre));
          const eq = el('div','eq');
          for (const s of x.equipo) eq.append(pkChico(s));
          f.append(eq);
          vs.append(f);
          if (lado === 'izq') vs.append(el('b', null, 'VS'));
        }
        const datos = el('div', 'datos-vivo ficha-torneo');
        datos.append(el('span', 'sede', ['Gran Ring', 'Ring Zafiro', 'Ring Amatista', 'Ring Jade', 'Ring Ámbar'][p.ring] ?? 'Coliseo'));
        const cuenta = el('span', 'aforo', String(p.mirando));
        cuenta.title = p.mirando + ' espectadores';
        cuenta.setAttribute('aria-label', cuenta.title);
        const publico = el('span');
        publico.append(cuenta,p.mirando===1 ? ' espectador' : ' espectadores');
        datos.prepend(iconoObjeto(1,'icono-obj-mercado'));
        datos.append(publico);
        raiz.append(vs, datos);
        if (k >= 0) {
          const ver = boton('Ver combate', () => this.mandar({ t: 'coliseo_mirar', ronda: r, k }), 'boton primario ver-ring');
          ver.prepend(iconoObjeto(714));
          raiz.append(ver);
        } else raiz.append(el('p', 'previa', 'Preparando el combate…'));
      } else this.pintarTorneo(raiz);
      if (t?.rondas.length) raiz.append(ir('llaves', 'Llaves'));
      raiz.append(ir('salon', 'Campeones'));
      if (t?.estado === 'jugando' && p && this.estado.yo.admin) {
        raiz.append(boton('Cancelar (admin)', () => this.mandar({ t: 'coliseo_cancelar' }), 'boton peligro'));
      }
      if (t?.estado === 'jugando' && p) raiz.append(el('small', 'reglas-vivo',
        'Nv. ' + t.nivel + ' · Hasta ' + t.limite + ' Pokémon · Sin mochila'));
    }
    c.append(raiz);
  }

  // ---- el torneo

  pintarTorneo(c) {
    const { torneo: t, yo } = this.estado;
    const cab = el('div', `cabeza-torneo${t ? ` ${t.estado}` : ''}`);
    cab.append(iconoObjeto(ICONO_COLISEO, 'icono-obj laurel'));
    const titulo = !t ? 'No hay torneo abierto'
      : t.estado === 'inscripcion' ? `Inscripciones abiertas · ${t.inscritos.length} de ${t.tam}`
        : t.estado === 'jugando' ? `En juego · ${t.nombresRondas[Math.max(0, t.ronda)] ?? ''}`
          : `Terminado · Campeón: ${t.inscritos[t.campeon]?.nombre ?? '?'}`;
    const info = el('div', 'info-torneo');
    info.append(el('h3', null, titulo));
    if (t) info.append(el('p', 'reglas-torneo', `${t.tam} jugadores · nivel ${t.nivel} parejo · hasta ${t.limite} POKéMON · sin mochila${t.organiza ? ` · organiza ${t.organiza}` : ''}`));
    cab.append(info);
    c.append(cab);
    if (t?.estado === 'inscripcion') return this.pintarInscripcion(c, t, yo);
    if (t?.estado === 'jugando' && yo.admin) c.append(boton('Cancelar (admin)', () => this.mandar({ t: 'coliseo_cancelar' }), 'boton peligro'));
    if (t?.estado === 'fin' && t.campeon !== null) c.append(retratoVS(this.retrato, t.inscritos[t.campeon], 'der'));
    if (!t || t.estado === 'fin') {
      if (yo.enIsla) this.pintarOrganizar(c);
      else c.append(el('p', 'nota-isla', 'Los torneos se organizan en la ISLA COLISEO. Solo los CAMPEONES de la LIGA llegan en el barco de CIUDAD PORTUAL, CIUDAD CARMÍN o CIUDAD OLIVO. Desde aquí puedes mirar las peleas del torneo.'));
    }
    return undefined;
  }

  pintarInscripcion(c, t, yo) {
    const lista = el('div', 'inscritos');
    for (let k = 0; k < t.tam; k++) {
      const x = t.inscritos[k];
      const f = el('div', `ficha-torneo${x ? '' : ' libre'}${k === yo.inscrito ? ' tuya' : ''}`);
      if (!x) { f.append(el('span', 'hueco', '?'), el('span', 'nombre', 'Lugar libre')); lista.append(f); continue; }
      const eq = el('span', 'eq');
      for (const s of x.equipo) eq.append(pkChico(s));
      const datos = el('span', 'datos');
      datos.append(el('span', 'nombre', x.nombre), el('span', 'region', `${REGIONES[x.region] ?? ''}${x.nombre === t.organiza ? ' · organiza' : ''}`), eq);
      f.append(figura(this.retrato, x, 0), datos);
      lista.append(f);
    }
    const acc = el('div', 'acciones-torneo');
    if (yo.inscrito < 0) {
      if (yo.enIsla) {
        c.append(this.selector(t.limite, t.nivel));
        acc.append(boton('Inscribirme', () => this.mandar({ t: 'coliseo_inscribir', elegidos: this.elegidos }), 'boton primario'));
      } else c.append(el('p', 'nota-isla', 'Para inscribirte tienes que estar en la ISLA COLISEO (con la RECEPCIONISTA).'));
    } else {
      acc.append(boton('Salir del torneo', () => this.mandar({ t: 'coliseo_salir' }), 'boton gris'));
      if (yo.organiza) {
        const ya = boton(`Empezar ya (${t.inscritos.length})`, () => this.mandar({ t: 'coliseo_empezar' }), 'boton primario');
        ya.disabled = t.inscritos.length < 2;
        acc.append(ya, boton('Cancelar torneo', () => this.mandar({ t: 'coliseo_cancelar' }), 'boton peligro'));
      }
    }
    if (yo.admin && !yo.organiza) acc.append(boton('Cancelar (admin)', () => this.mandar({ t: 'coliseo_cancelar' }), 'boton peligro'));
    c.append(acc, lista, el('p', 'ayuda-torneo', 'Cuando se llene (o quien organiza lo empiece) se sortea la llave. El árbitro llama a cada pareja a un ring: si no estás en la isla en 90 s, pierdes.'));
  }

  pintarOrganizar(c) {
    const caja = el('div', 'organizar');
    caja.append(el('h4', null, 'Organiza un torneo'));
    const fila = el('div', 'fila-reglas');
    const opcion = (txt, clave, valores, fmt) => {
      const l = el('label', null, txt);
      const s = el('select');
      for (const v of valores) {
        const o = el('option', null, fmt(v));
        o.value = String(v);
        if (v === this.reglas[clave]) o.selected = true;
        s.append(o);
      }
      s.addEventListener('change', () => { this.reglas[clave] = Number(s.value); this.repintar(); });
      l.append(s);
      fila.append(l);
    };
    opcion('Jugadores', 'tam', [4, 8, 16], (v) => `${v}`);
    opcion('Nivel', 'nivel', [50, 100], (v) => `${v} (todos)`);
    opcion('POKéMON', 'limite', [3, 4, 6], (v) => `hasta ${v}`);
    caja.append(fila, this.selector(this.reglas.limite, this.reglas.nivel));
    const acc = el('div', 'acciones-torneo');
    acc.append(boton('Abrir torneo', () => this.mandar({ t: 'coliseo_crear', ...this.reglas, elegidos: this.elegidos }), 'boton primario'));
    caja.append(acc);
    c.append(caja);
  }

  // Elegir con qué POKéMON de tu equipo entras (en el orden en que los eliges)
  selector(limite, nivel) {
    const eq = this.equipo?.() ?? [];
    if (!this.elegidos) this.elegidos = eq.slice(0, limite).map((_, i) => i);
    this.elegidos = this.elegidos.filter((i) => i < eq.length).slice(0, limite);
    const caja = el('div', 'elige-equipo');
    caja.append(el('p', 'ayuda-torneo', `Tu equipo para el torneo (hasta ${limite}, en este orden). Todos pelean a nivel ${nivel}; tu equipo de la historia no cambia.`));
    const fila = el('div', 'chips-pk');
    eq.forEach((s, i) => {
      const k = this.elegidos.indexOf(i);
      const b = boton('', () => {
        if (k >= 0) this.elegidos.splice(k, 1);
        else if (this.elegidos.length < limite) this.elegidos.push(i);
        this.sonido?.efecto('seleccion');
        this.repintar();
      }, `chip-pk${k >= 0 ? ' elegido' : ''}`);
      b.setAttribute('aria-pressed', String(k >= 0));
      b.append(iconoPk(s.especie, s.shiny === true), el('span', 'nombre', `${this.nombreEspecie(s.especie)} Nv.${s.nivel}`));
      if (k >= 0) b.append(el('span', 'orden', String(k + 1)));
      fila.append(b);
    });
    if (!eq.length) fila.append(el('p', 'nota-isla', 'No tienes POKéMON en tu equipo.'));
    caja.append(fila);
    return caja;
  }

  mandar(m) {
    this.sonido?.efecto('seleccion');
    this.nota('');
    this.enviar(m);
  }

  // ---- la llave

  pintarLlave(c, t) {
    const llave = el('div', 'llave');
    t.rondas.forEach((ro, r) => {
      const col = el('div', `ronda-llave${r === t.ronda && t.estado === 'jugando' ? ' actual' : ''}`);
      col.append(el('h4', 'titulo-ronda', t.nombresRondas[r]));
      const lista = el('div', 'partidas');
      ro.forEach((p, k) => lista.append(this.partida(t, p, r, k)));
      col.append(lista);
      llave.append(col);
    });
    const cc = el('div', 'ronda-llave final-llave');
    cc.append(el('h4', 'titulo-ronda', 'CAMPEÓN'));
    const caja = el('div', `copa-llave${t.campeon !== null ? ' ganada' : ''}`);
    const copa = el('canvas', 'trofeo-chico');
    dibujarTrofeo(copa);
    caja.append(copa);
    if (t.campeon !== null) { const x = t.inscritos[t.campeon]; caja.append(figura(this.retrato, x, 0), el('span', 'nombre', x.nombre)); } else caja.append(el('span', 'nombre', '¿Quién será?'));
    cc.append(caja);
    llave.append(cc);
    c.append(llave);
  }

  partida(t, p, r, k) {
    const d = el('div', `partida ${p.estado}`);
    for (const i of [p.a, p.b]) {
      const fila = el('div', 'lado');
      if (i === null) {
        fila.classList.add('vacio');
        fila.append(el('span', 'nombre', r === 0 && p.estado === 'hecho' ? 'Pase libre' : '…'));
      } else {
        const x = t.inscritos[i];
        const eq = el('span', 'eq');
        for (const s of x.equipo) eq.append(pkChico(s));
        fila.append(figura(this.retrato, x, 0, 'figura-coliseo chica'), el('span', 'nombre', x.nombre), eq);
        if (p.ganador === i) fila.classList.add('gana');
        else if (p.ganador !== null) fila.classList.add('pierde');
        if (!x.conectado) fila.classList.add('desconectado');
      }
      d.append(fila);
    }
    const ring = p.ring !== null ? NOMBRES_RINGS[p.ring] : '';
    const pie = el('div', 'pie-partida');
    if (p.estado === 'peleando') {
      pie.append(el('span', 'en-vivo', 'EN VIVO'), el('span', 'ring', ring), el('span', 'mirando', `${p.mirando} mirando`));
      pie.append(boton('Mirar', () => this.mandar({ t: 'coliseo_mirar', ronda: r, k }), 'boton chico'));
    } else if (p.estado === 'llamado') pie.append(el('span', 'al-ring', `¡Al ${ring}!`));
    else if (p.estado === 'hecho' && p.wo) pie.append(el('span', 'wo', { libre: 'Pase libre', ausente: 'No se presentó', empate: 'Pasa por semilla' }[p.wo]));
    if (pie.childNodes.length) d.append(pie);
    return d;
  }

  // ---- el salón de campeones

  pintarSalon(c) {
    const lista = this.estado.salon;
    if (this.estado.ranking.length) {
      c.append(el('h4', null, 'Ranking histórico'));
      for (const [i, f] of this.estado.ranking.entries()) {
        const linea = el('div', 'fila-ranking');
        linea.append(el('strong', null, (i + 1) + '. ' + f.nombre), el('span', null, f.titulos + (f.titulos === 1 ? ' título' : ' títulos')));
        linea.prepend(iconoObjeto(163, 'icono-obj-mercado'));
        c.append(linea);
      }
      c.append(el('small', null, 'Títulos por cuenta. Para invitados se cuentan las últimas 30 finales.'), el('h4', null, 'Últimos campeones'));
    }
    if (!lista.length) { c.append(el('p', 'vacio-coliseo', 'Todavía nadie ha ganado un torneo. ¡Sé el primero!')); return; }
    const ul = el('ol', 'salon');
    lista.forEach((e, k) => {
      const li = el('li', `campeon-salon${k === 0 ? ' ultimo' : ''}`);
      const eq = el('span', 'eq');
      for (const s of e.equipo) eq.append(iconoPk(s.especie, s.shiny));
      const datos = el('div', 'datos');
      datos.append(
        el('span', 'nombre', e.nombre),
        el('span', 'detalle', `${REGIONES[e.region] ?? ''}${e.region ? ' · ' : ''}${fecha(e.fecha)} · torneo de ${e.jugadores}, nivel ${e.nivel}${e.subcampeon ? ` · final contra ${e.subcampeon}` : ''}`),
        eq,
      );
      const copa = el('canvas', 'trofeo-chico');
      dibujarTrofeo(copa);
      li.append(copa, figura(this.retrato, e, 0), datos);
      ul.append(li);
    });
    c.append(ul);
  }
}

// ------------------------------------------------------------ el espectáculo (encima del juego)

export class Espectaculo {
  // raiz: donde van las pantallas (#pantalla); combate: la ventana de las peleas (#combate)
  // retrato(p), nombreEspecie(sp), sonido, enviar(msg)
  constructor({ raiz, combate, retrato, nombreEspecie, sonido, enviar }) {
    Object.assign(this, { raiz, combate, retrato, nombreEspecie, sonido, enviar });
    this.cola = [];
    this.anuncioActual = null;
    this.escena = null;
    this.tira = null;
  }

  // ---- los anuncios (arriba, uno tras otro)

  anuncio(m) {
    const t = texto(m?.texto, 200);
    if (!t) return;
    this.cola.push({ texto: t, mirar: entero(m.mirar, 1, 2 ** 31) ? m.mirar : 0, menor: m.menor === true });
    // si se juntan muchos, los chicos se saltan
    while (this.cola.length > 5) { const i = this.cola.findIndex((a) => a.menor); this.cola.splice(i >= 0 ? i : 0, 1); }
    if (!this.anuncioActual) this.siguienteAnuncio();
  }

  siguienteAnuncio() {
    this.anuncioActual?.remove();
    this.anuncioActual = null;
    const a = this.cola.shift();
    if (!a) return;
    const d = el('div', `anuncio-coliseo${a.menor ? ' menor' : ''}`);
    d.setAttribute('role', 'status');
    d.append(iconoObjeto(ICONO_COLISEO, 'icono-obj laurel'), el('span', 'texto', a.texto));
    if (a.mirar) d.append(boton('Mirar', () => { this.enviar({ t: 'espectar', id: a.mirar }); this.siguienteAnuncio(); }, 'boton chico'));
    d.addEventListener('click', (e) => { if (e.target === d || e.target.classList?.contains('texto')) this.siguienteAnuncio(); });
    this.raiz.append(d);
    this.anuncioActual = d;
    if (!a.menor) this.sonido?.efecto('admiracion');
    clearTimeout(this.relojAnuncio);
    this.relojAnuncio = setTimeout(() => this.siguienteAnuncio(), a.menor ? 4200 : 7000);
  }

  // ---- pantallas grandes

  cerrarEscena() {
    if (!this.escena) return;
    cancelAnimationFrame(this.escena.anim);
    clearTimeout(this.escena.reloj);
    for (const r of this.escena.relojes ?? []) clearTimeout(r);
    this.escena.nodo.remove();
    this.escena = null;
  }

  abrirEscena(clase, duracion) {
    this.cerrarEscena();
    const nodo = el('section', `escena-coliseo ${clase}`);
    nodo.setAttribute('role', 'dialog');
    nodo.addEventListener('click', () => this.cerrarEscena());
    this.raiz.append(nodo);
    this.escena = { nodo, relojes: [], reloj: setTimeout(() => this.cerrarEscena(), duracion) };
    return nodo;
  }

  despues(ms, fn) { this.escena?.relojes.push(setTimeout(fn, ms)); }

  tarjeta(f, lado) {
    const t = el('div', `tarjeta-finalista ${lado}`);
    const fig = retratoVS(this.retrato, f, lado);
    const eq = el('div', 'eq');
    f.equipo.forEach((s, k) => { const i = iconoPk(s.especie, s.shiny); i.style.setProperty('--k', String(k)); eq.append(i); });
    t.append(
      el('div', 'foco'), fig, el('span', 'nombre', f.nombre),
      el('span', 'region', `${REGIONES[f.region] ?? 'CAMPEÓN'}${f.victorias ? ` · ${f.victorias} ${f.victorias === 1 ? 'victoria' : 'victorias'}` : ''}`), eq,
    );
    return t;
  }

  // La entrada de los finalistas: los dos entran por los lados, VS, y sus equipos
  final(m) {
    const a = limpiarFicha(m?.a), b = limpiarFicha(m?.b);
    if (!a || !b) return;
    const ms = entero(m.ms, 1000, 60000) ? m.ms : 12000;
    const n = this.abrirEscena('final', Math.max(1500, ms - 400));
    const particulas = el('canvas', 'confeti');
    n.append(particulas);
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) this.lanzarConfeti(particulas);
    n.style.setProperty('--dura', `${ms}ms`);
    const titulo = el('h2', 'titulo-final');
    [...'LA GRAN FINAL'].forEach((ch, k) => { const s = el('span', null, ch); s.style.setProperty('--k', String(k)); titulo.append(s); });
    const vs = el('div', 'vs', 'VS');
    n.append(el('div', 'haces'), titulo, this.tarjeta(a, 'izq'), vs, this.tarjeta(b, 'der'), el('p', 'sub-final', '¡Todos al GRAN RING del COLISEO!'));
    this.sonido?.efecto('admiracion');
    this.despues(700, () => this.sonido?.efecto('choque'));
    this.despues(1300, () => this.sonido?.efecto('choque'));
    this.despues(2000, () => { this.sonido?.efecto('pokeball'); n.classList.add('destello'); });
  }

  // El campeón: su trofeo, confeti y su equipo
  campeon(m) {
    const c = limpiarFicha(m?.campeon);
    if (!c) return;
    const sub = limpiarFicha(m?.subcampeon);
    // Descarta las invitaciones a peleas ya terminadas.
    this.cola = this.cola.filter(a => !a.mirar);
    if (this.anuncioActual?.querySelector('button')) this.siguienteAnuncio();
    const n = this.abrirEscena('campeon', 16000);
    const confeti = el('canvas', 'confeti');
    const copa = el('canvas', 'trofeo-grande');
    dibujarTrofeo(copa);
    const brillos = el('div', 'brillos');
    for (let k = 0; k < 8; k++) { const b = el('span', 'brillo'); b.style.setProperty('--k', String(k)); brillos.append(b); }
    const podio = el('div', 'podio');
    const copaCaja = el('div', 'copa-caja');
    copaCaja.append(copa, brillos);
    podio.append(copaCaja, figura(this.retrato, c, 0, 'figura-coliseo grande'));
    const eq = el('div', 'eq-campeon');
    c.equipo.forEach((s, k) => { const d = dibujoPk(s.especie, 'dibujo-pk', s.shiny); d.style.setProperty('--k', String(k)); eq.append(d); });
    const jugadores = entero(m?.campeon?.jugadores, 2, 16) ? m.campeon.jugadores : null;
    const nivel = [50, 100].includes(m?.campeon?.nivel) ? m.campeon.nivel : null;
    n.append(
      confeti, el('p', 'pre-campeon', '¡TENEMOS CAMPEÓN!'), podio, el('h2', 'nombre-campeon', c.nombre),
      el('p', 'sub-campeon', ['CAMPEÓN DEL COLISEO', sub ? `final contra ${sub.nombre}` : '', jugadores ? `torneo de ${jugadores}` : '', nivel ? `nivel ${nivel}` : ''].filter(Boolean).join(' · ')),
      eq,
    );
    const cerrar = boton('¡Bravo!', () => this.cerrarEscena(), 'boton primario');
    n.append(cerrar);
    this.sonido?.efecto('objeto');
    this.despues(1400, () => this.sonido?.efecto('evolucion'));
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) this.lanzarConfeti(confeti);
  }

  lanzarConfeti(c) {
    const g = c.getContext('2d');
    const COLORES = ['#f8d038', '#ee4a40', '#58a8f8', '#58d070', '#a070e8', '#ffffff', '#f09a30'];
    const ajustar = () => { c.width = Math.max(1, Math.floor(c.clientWidth / 2)); c.height = Math.max(1, Math.floor(c.clientHeight / 2)); };
    ajustar();
    const nuevo = (arriba) => ({
      x: Math.random() * c.width, y: arriba ? -Math.random() * c.height : Math.random() * c.height, v: 0.6 + Math.random() * 1.4,
      dx: (Math.random() - 0.5) * 0.8, a: Math.random() * 6.28, va: (Math.random() - 0.5) * 0.3,
      w: 2 + Math.floor(Math.random() * 3), h: 1 + Math.floor(Math.random() * 3), col: COLORES[Math.floor(Math.random() * COLORES.length)],
    });
    const lista = Array.from({ length: 150 }, () => nuevo(true));
    const paso = () => {
      if (!this.escena || !c.isConnected) return;
      if (c.width !== Math.floor(c.clientWidth / 2)) ajustar();
      g.clearRect(0, 0, c.width, c.height);
      for (const p of lista) {
        p.y += p.v; p.x += p.dx + Math.sin(p.a) * 0.4; p.a += p.va;
        if (p.y > c.height + 4) Object.assign(p, nuevo(true), { y: -4 });
        g.fillStyle = p.col;
        const w = Math.max(1, Math.round(p.w * Math.abs(Math.cos(p.a))));
        g.fillRect(Math.round(p.x), Math.round(p.y), w, p.h);
      }
      this.escena.anim = requestAnimationFrame(paso);
    };
    this.escena.anim = requestAnimationFrame(paso);
  }

  // ---- las gradas en la ventana de la pelea del torneo

  // Empieza una pelea (la tuya o la que miras): si es del torneo, arriba va su ronda y su ring y debajo las gradas
  enPelea(m) {
    this.cerrarGradas();
    if (!m?.torneo || typeof m.torneo !== 'object') {
      this.cerrarEscena();
      return;
    }
    if (this.escena?.nodo.classList.contains('final')) this.cerrarEscena(); // empieza la final: se quita la entrada
    this.anuncioActual?.remove();
    this.anuncioActual = null;
    clearTimeout(this.relojAnuncio);
    this.cola = [];
    const t = m.torneo;
    const ronda = texto(t.nombreRonda, 24), ring = NOMBRES_RINGS[indiceO(t.ring, NOMBRES_RINGS.length) ?? 0];
    const tira = el('div', `gradas-coliseo${t.final === true ? ' final' : ''}`);
    const cab = el('div', 'cartel-torneo');
    cab.append(iconoObjeto(ICONO_COLISEO, 'icono-obj laurel'), el('span', null, `TORNEO DEL COLISEO · ${ronda} · ${ring}`));
    this.publico = el('div', 'publico');
    this.cuenta = el('span', 'cuenta-publico', 'Nadie en las gradas todavía');
    tira.append(cab, this.publico, this.cuenta);
    this.tira = { nodo: tira, pelea: entero(m.pelea, 1, 2 ** 31) ? m.pelea : 0 };
    // va justo debajo del título de la ventana
    const cabeza = this.combate.querySelector('.cabeza');
    if (cabeza) cabeza.after(tira); else this.combate.prepend(tira);
  }

  gradas(m) {
    if (!this.tira || m?.pelea !== this.tira.pelea) return;
    const lista = (Array.isArray(m.publico) ? m.publico : []).slice(0, 24).map(limpiarFicha).filter(Boolean);
    const total = entero(m.total, 0, 999) ? m.total : lista.length;
    this.publico.replaceChildren(...lista.map((p, k) => {
      const d = el('span', 'espectador');
      d.title = p.nombre;
      d.style.setProperty('--k', String(k % 6));
      d.append(figura(this.retrato, p, 1, 'figura-coliseo gradas'));
      return d;
    }));
    this.cuenta.textContent = total ? `${total} ${total === 1 ? 'persona mirando' : 'personas mirando'}` : 'Nadie en las gradas todavía';
  }

  cerrarGradas() {
    this.tira?.nodo.remove();
    this.tira = null;
  }
}
