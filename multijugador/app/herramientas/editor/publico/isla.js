// Pintar la Isla Coliseo: eliges piezas de su tileset (las que sacó el extractor de tu ROM: datos/mapas/91.0-piezas.*)
// y las pintas encima del diseño (herramientas/disenos/coliseo.mjs); también dónde se camina. Se guarda en
// herramientas/disenos/isla-coliseo.pintado.json y "Aplicar al juego" corre el extractor para rehacer la isla.
import { revisarIsla, nombreNpc } from '/revisarIsla.js';

const T = 16; // pixeles por casilla
const V = 2; // casillas de mar que se ven alrededor
const ZOOMS = [1, 2, 3, 4, 5];
const MAX_DESHACER = 100;
const MAX_RECIENTES = 12;

const $ = (s) => document.querySelector(s);
function el(tag, props = {}, ...hijos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const h of hijos.flat()) if (h !== null && h !== undefined && h !== false) e.append(h);
  return e;
}
const cargarImagen = (url) => new Promise((ok, mal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => mal(new Error(url)); i.src = url; });
const hex = (id) => `0x${id.toString(16).padStart(3, '0')}`;
const vacio = () => ({ piezas: {}, paredes: {} });

const S = {
  isla: null, margen: 0, rom: { ruta: '', existe: false },
  info: null, hoja: null, abajo: null, arriba: null, npcs: [],
  porId: new Map(), // metatile -> [posición en la hoja, bloque completo, 1 si es agua que se surfea]
  pintado: vacio(), guardado: JSON.stringify(vacio()), avisosServidor: [],
  herr: 'pincel', sel: null, recientes: [], zoom: 3, zoomPaleta: 1, hover: null, hoverPaleta: null, trazo: null,
  deshacer: [], rehacer: [], aplicando: false,
};

// ---------------------------------------------------------------- lo que hay en cada casilla

const clave = (x, y) => `${x},${y}`;
const dentro = (x, y) => x >= 0 && y >= 0 && x < S.isla.ancho && y < S.isla.alto;
const colision = (b) => (((b >> 10) & 3) ? 1 : 0);
const valorDe = (id) => S.porId.get(id)?.[1] ?? (0x3000 | id);
const bloqueDiseno = (x, y) => S.info.diseno[y * S.isla.ancho + x];
// sin las paredes pintadas: la pieza pintada (o la del diseño) con su colisión de siempre
const bloqueSinPared = (x, y) => { const p = S.pintado.piezas[clave(x, y)]; return p !== undefined ? valorDe(p) : bloqueDiseno(x, y); };
function bloqueEn(x, y) {
  const b = bloqueSinPared(x, y), w = S.pintado.paredes[clave(x, y)];
  return w === undefined ? b : (b & ~0x0C00) | (w ? 0x0400 : 0);
}
const idEn = (x, y) => S.pintado.piezas[clave(x, y)] ?? (bloqueDiseno(x, y) & 0x3FF);
const pared = (x, y) => colision(bloqueEn(x, y)) === 1;
// a la altura del agua: las que son agua se surfean y las otras se pisan (un muelle)
const esAgua = (b) => (b >> 12) === 1 && S.porId.get(b & 0x3FF)?.[2] === 1;
const sePisa = (b) => !colision(b) && !esAgua(b);
const pisable = (x, y) => sePisa(bloqueEn(x, y));
function comoEs(b) {
  if (colision(b)) return 'no se camina';
  if (esAgua(b)) return 'agua (se surfea)';
  return 'se camina';
}
// lo que cambió desde la última vez que se aplicó al juego
const pendiente = (k) => S.pintado.piezas[k] !== S.info.aplicado.piezas?.[k] || S.pintado.paredes[k] !== S.info.aplicado.paredes?.[k];

// ---------------------------------------------------------------- arranque

async function iniciar() {
  enlazar();
  let r;
  try { r = await fetch('/api/islas').then((x) => x.json()); } catch { pista('No pude hablar con el editor. ¿Sigue abierto?'); return; }
  S.isla = r.islas?.[0] ?? null;
  S.margen = r.margen ?? 0;
  ponerRom(r.rom);
  if (!S.isla) { pista('No hay islas para pintar.'); return; }
  try { S.pintado = await fetch(`/api/islas/${S.isla.clave}/pintado`).then((x) => x.json()); } catch { S.pintado = vacio(); }
  S.guardado = JSON.stringify(S.pintado);
  if (!S.isla.paleta) {
    pista('Falta la paleta de piezas: escribe la ruta de tu ROM a la derecha y dale "Aplicar al juego" una vez.');
    estado('Sin paleta todavía');
    return;
  }
  await recargar();
  centrarEn(Math.floor(S.isla.ancho / 2), Math.floor(S.isla.alto / 2));
}

// lo que sacó el extractor: la isla dibujada, sus datos y la paleta (después de aplicar, otra vez)
async function recargar() {
  const t = Date.now();
  const id = S.isla.id;
  try {
    const [info, mapa, hoja, abajo, arriba] = await Promise.all([
      fetch(`/datos/mapas/${id}-piezas.json?t=${t}`).then((x) => { if (!x.ok) throw new Error('sin paleta'); return x.json(); }),
      fetch(`/datos/mapas/${id}.json?t=${t}`).then((x) => { if (!x.ok) throw new Error('sin mapa'); return x.json(); }),
      cargarImagen(`/datos/mapas/${id}-piezas.png?t=${t}`), cargarImagen(`/datos/mapas/${id}-abajo.png?t=${t}`),
      cargarImagen(`/datos/mapas/${id}-arriba.png?t=${t}`),
    ]);
    if (!Array.isArray(info.diseno)) info.diseno = info.bloques; // de antes de que el extractor lo escribiera
    info.aplicado ??= vacio();
    Object.assign(S, { info, hoja, abajo, arriba, npcs: Array.isArray(mapa.npcs) ? mapa.npcs : [] });
    S.margen = Number.isInteger(mapa.margen) ? mapa.margen : S.margen;
  } catch (e) {
    pista(`No pude cargar la isla: ${e.message}`);
    return;
  }
  S.porId = new Map(S.info.paleta.map(([id, b, agua], k) => [id, [k, b, agua ?? ((b >> 12) === 1 ? 1 : 0)]]));
  const lienzo = $('#lienzo');
  lienzo.width = (S.isla.ancho + 2 * V) * T;
  lienzo.height = (S.isla.alto + 2 * V) * T;
  aplicarZoom();
  const paleta = $('#paleta');
  paleta.width = S.hoja.width;
  paleta.height = Math.ceil(S.info.paleta.length / S.info.columnas) * T;
  aplicarZoomPaleta();
  if (S.sel === null) elegir(S.info.paleta.find(([, b]) => sePisa(b))?.[0] ?? S.info.paleta[0][0], false);
  todo();
  pista(ayuda());
}

function enlazar() {
  const lienzo = $('#lienzo');
  lienzo.addEventListener('pointerdown', alPresionar);
  lienzo.addEventListener('pointermove', alMover);
  lienzo.addEventListener('pointerup', alSoltar);
  lienzo.addEventListener('pointercancel', alSoltar);
  lienzo.addEventListener('pointerleave', () => { S.hover = null; dibujar(); });
  lienzo.addEventListener('contextmenu', (ev) => ev.preventDefault());
  const paleta = $('#paleta');
  paleta.addEventListener('click', (ev) => { const id = piezaDePaleta(ev); if (id !== null) elegir(id); });
  paleta.addEventListener('pointermove', (ev) => {
    S.hoverPaleta = piezaDePaleta(ev);
    if (S.hoverPaleta !== null) pista(`Pieza ${hex(S.hoverPaleta)}: ${comoEs(valorDe(S.hoverPaleta))}.`);
    dibujarPaleta();
  });
  paleta.addEventListener('pointerleave', () => { S.hoverPaleta = null; dibujarPaleta(); pista(ayuda()); });
  for (const b of document.querySelectorAll('#herramientas button')) b.addEventListener('click', () => ponerHerramienta(b.dataset.herr));
  for (const id of ['ver-rejilla', 'ver-paredes', 'ver-rings', 'ver-npcs']) $(`#${id}`).addEventListener('change', dibujar);
  $('#menos').addEventListener('click', () => cambiarZoom(-1));
  $('#mas').addEventListener('click', () => cambiarZoom(1));
  $('#paleta-zoom').addEventListener('click', () => { S.zoomPaleta = S.zoomPaleta === 1 ? 2 : 1; aplicarZoomPaleta(); });
  $('#deshacer').addEventListener('click', deshacer);
  $('#rehacer').addEventListener('click', rehacer);
  $('#guardar').addEventListener('click', () => guardar());
  $('#aplicar').addEventListener('click', aplicar);
  $('#usar-rom').addEventListener('click', usarRom);
  $('#rom').addEventListener('keydown', (ev) => { if (ev.key === 'Enter') usarRom(); });
  document.addEventListener('keydown', alTeclear);
  window.addEventListener('beforeunload', (ev) => { if (sucio()) { ev.preventDefault(); ev.returnValue = ''; } });
}

// ---------------------------------------------------------------- dibujo

function pieza(c, id, x, y, escala = 1) {
  const k = S.porId.get(id)?.[0];
  if (k === undefined || !S.hoja) return;
  const cols = S.info.columnas;
  c.drawImage(S.hoja, (k % cols) * T, Math.floor(k / cols) * T, T, T, x, y, T * escala, T * escala);
}

function dibujar() {
  const lienzo = $('#lienzo');
  const c = lienzo.getContext('2d');
  c.imageSmoothingEnabled = false;
  c.clearRect(0, 0, lienzo.width, lienzo.height);
  if (!S.info) return;
  const { ancho, alto } = S.isla;
  const o = (S.margen - V) * T, W = lienzo.width, H = lienzo.height;
  c.drawImage(S.abajo, o, o, W, H, 0, 0, W, H);
  c.drawImage(S.arriba, o, o, W, H, 0, 0, W, H);
  const px = (x) => (x + V) * T;
  // la imagen es la de la última vez que se aplicó: encima, lo que cambió desde entonces
  for (let y = 0; y < alto; y++) for (let x = 0; x < ancho; x++) {
    const k = clave(x, y);
    if (S.pintado.piezas[k] !== S.info.aplicado.piezas?.[k]) pieza(c, idEn(x, y), px(x), px(y));
  }
  // el rectángulo que se está arrastrando
  const r = rectTrazo();
  if (r && S.herr === 'pincel') {
    c.globalAlpha = 0.75;
    for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) pieza(c, S.sel, px(x), px(y));
    c.globalAlpha = 1;
  }
  if ($('#ver-paredes').checked) {
    c.fillStyle = 'rgba(255, 60, 60, 0.38)';
    for (let y = 0; y < alto; y++) for (let x = 0; x < ancho; x++) if (pared(x, y)) c.fillRect(px(x), px(y), T, T);
  }
  if ($('#ver-rejilla').checked) {
    c.strokeStyle = 'rgba(255, 255, 255, 0.13)';
    c.lineWidth = 1;
    c.beginPath();
    for (let x = 0; x <= ancho; x++) { c.moveTo(px(x) + 0.5, px(0)); c.lineTo(px(x) + 0.5, px(alto)); }
    for (let y = 0; y <= alto; y++) { c.moveTo(px(0), px(y) + 0.5); c.lineTo(px(ancho), px(y) + 0.5); }
    c.stroke();
  }
  // lo que falta aplicar al juego: una esquina amarilla
  c.fillStyle = '#ffcb3d';
  for (let y = 0; y < alto; y++) for (let x = 0; x < ancho; x++) {
    if (!pendiente(clave(x, y))) continue;
    c.beginPath(); c.moveTo(px(x), px(y)); c.lineTo(px(x) + 6, px(y)); c.lineTo(px(x), px(y) + 6); c.fill();
  }
  if ($('#ver-rings').checked) {
    c.font = 'bold 8px system-ui, sans-serif';
    for (const g of S.isla.guias) {
      c.setLineDash([4, 3]);
      c.strokeStyle = '#ffcb3d';
      c.lineWidth = 1;
      c.strokeRect(px(g.x) + 0.5, px(g.y) + 0.5, g.w * T - 1, g.h * T - 1);
      c.setLineDash([]);
      c.fillStyle = 'rgba(0, 0, 0, 0.6)';
      const w = c.measureText(g.nombre).width + 6;
      c.fillRect(px(g.x), px(g.y) - 10, w, 10);
      c.fillStyle = '#ffcb3d';
      c.fillText(g.nombre, px(g.x) + 3, px(g.y) - 2);
      for (const [x, y] of g.peleadores) marca(c, px(x), px(y), pisable(x, y) ? '#6be38f' : '#ff6b6b', '⚔');
    }
    const l = S.isla.llegada;
    if (l) { marca(c, px(l.x), px(l.y), pisable(l.x, l.y) ? '#6be38f' : '#ff6b6b', '⚓'); etiqueta(c, 'BARCO', px(l.x) - 8, px(l.y) + T + 9); }
  }
  if ($('#ver-npcs').checked) {
    for (const n of S.npcs) {
      const habla = [[0, 1], [0, -1], [1, 0], [-1, 0]].some(([dx, dy]) => dentro(n.x + dx, n.y + dy) && pisable(n.x + dx, n.y + dy));
      marca(c, px(n.x), px(n.y), habla ? '#4fd1ff' : '#ff6b6b', '!');
      etiqueta(c, nombreNpc(n), px(n.x) - 8, px(n.y) - 3);
    }
  }
  // dónde está el ratón (con el pincel, la pieza que caería)
  if (S.hover && !S.trazo?.rect) {
    if (S.herr === 'pincel' && S.sel !== null) { c.globalAlpha = 0.7; pieza(c, S.sel, px(S.hover.x), px(S.hover.y)); c.globalAlpha = 1; }
    c.strokeStyle = '#fff';
    c.lineWidth = 1;
    c.strokeRect(px(S.hover.x) + 0.5, px(S.hover.y) + 0.5, T - 1, T - 1);
  }
  if (r) { c.strokeStyle = S.herr === 'borrar' ? '#ff6b6b' : '#fff'; c.strokeRect(px(r.x0) + 0.5, px(r.y0) + 0.5, (r.x1 - r.x0 + 1) * T - 1, (r.y1 - r.y0 + 1) * T - 1); }
}

function etiqueta(c, texto, x, y) {
  c.font = 'bold 8px system-ui, sans-serif';
  const w = c.measureText(texto).width + 6;
  c.fillStyle = 'rgba(0, 0, 0, 0.6)';
  c.fillRect(x, y - 8, w, 10);
  c.fillStyle = '#e8ecf8';
  c.fillText(texto, x + 3, y);
}

function marca(c, x, y, color, texto) {
  c.fillStyle = color;
  c.beginPath(); c.arc(x + T / 2, y + T / 2, 5, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#0d1324';
  c.font = 'bold 8px system-ui, sans-serif';
  c.textAlign = 'center';
  c.fillText(texto, x + T / 2, y + T / 2 + 3);
  c.textAlign = 'start';
}

function dibujarPaleta() {
  const p = $('#paleta');
  const c = p.getContext('2d');
  c.imageSmoothingEnabled = false;
  c.clearRect(0, 0, p.width, p.height);
  if (!S.hoja) return;
  c.drawImage(S.hoja, 0, 0);
  const cols = S.info.columnas;
  const cuadro = (id, color) => {
    const k = S.porId.get(id)?.[0];
    if (k === undefined) return;
    c.strokeStyle = color; c.lineWidth = 2;
    c.strokeRect((k % cols) * T + 1, Math.floor(k / cols) * T + 1, T - 2, T - 2);
  };
  if (S.hoverPaleta !== null) cuadro(S.hoverPaleta, '#fff');
  if (S.sel !== null) cuadro(S.sel, '#ffcb3d');
}

function dibujarElegida() {
  const c = $('#elegida').getContext('2d');
  c.imageSmoothingEnabled = false;
  c.clearRect(0, 0, T, T);
  if (S.sel === null) return;
  pieza(c, S.sel, 0, 0);
  $('#elegida-texto').textContent = `Pieza ${hex(S.sel)}: ${comoEs(valorDe(S.sel))}.`;
  const caja = $('#recientes');
  caja.replaceChildren(...S.recientes.map((id) => {
    const lz = el('canvas', { width: T, height: T });
    const cc = lz.getContext('2d');
    cc.imageSmoothingEnabled = false;
    pieza(cc, id, 0, 0);
    return el('button', { type: 'button', class: id === S.sel ? 'activo' : '', title: `${hex(id)}: ${comoEs(valorDe(id))}`, onclick: () => elegir(id) }, lz);
  }));
}

function pintarCuenta() {
  const piezas = Object.keys(S.pintado.piezas).length, paredes = Object.keys(S.pintado.paredes).length;
  let sinAplicar = 0;
  const ks = new Set([...Object.keys(S.pintado.piezas), ...Object.keys(S.pintado.paredes),
    ...Object.keys(S.info?.aplicado.piezas ?? {}), ...Object.keys(S.info?.aplicado.paredes ?? {})]);
  for (const k of ks) if (S.info && pendiente(k)) sinAplicar++;
  $('#cuenta').textContent = `${piezas} casillas pintadas y ${paredes} paredes cambiadas. `
    + (sinAplicar ? `${sinAplicar} sin aplicar al juego (esquina amarilla).` : 'Todo está aplicado al juego.');
}

// lo mínimo para que se pueda jugar (revisarIsla.js), con lo pintado aunque no esté aplicado
function pintarAvisos() {
  const lista = [...S.avisosServidor];
  if (S.info) {
    lista.push(...revisarIsla({
      ancho: S.isla.ancho, alto: S.isla.alto, pisable, llegada: S.isla.llegada,
      peleadores: S.isla.guias.flatMap((g) => g.peleadores.map(([x, y]) => ({ nombre: g.nombre, x, y }))),
      npcs: S.npcs.map((n) => ({ nombre: nombreNpc(n), x: n.x, y: n.y })),
    }));
  }
  $('#avisos').replaceChildren(...(lista.length ? lista.map((t) => el('li', {}, t)) : [el('li', { class: 'ok' }, 'Se puede jugar: se llega del barco a los rings y a los NPCs del torneo.')]));
}

function todo() { dibujar(); dibujarPaleta(); dibujarElegida(); pintarCuenta(); pintarAvisos(); estadoGuardado(); }

// ---------------------------------------------------------------- herramientas

function aplicarZoom() {
  const l = $('#lienzo');
  l.style.width = `${l.width * S.zoom}px`;
  l.style.height = `${l.height * S.zoom}px`;
  $('#zoom').textContent = `x${S.zoom}`;
}
function cambiarZoom(d) {
  const caja = $('#lienzo-caja');
  const cx = (caja.scrollLeft + caja.clientWidth / 2) / S.zoom, cy = (caja.scrollTop + caja.clientHeight / 2) / S.zoom;
  const k = ZOOMS.indexOf(S.zoom);
  S.zoom = ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, k + d))];
  aplicarZoom();
  caja.scrollTo({ left: cx * S.zoom - caja.clientWidth / 2, top: cy * S.zoom - caja.clientHeight / 2 });
}
function aplicarZoomPaleta() {
  const p = $('#paleta');
  p.style.width = `${p.width * S.zoomPaleta}px`;
  p.style.height = `${p.height * S.zoomPaleta}px`;
  $('#paleta-zoom').textContent = `x${S.zoomPaleta}`;
}
function centrarEn(x, y) {
  const caja = $('#lienzo-caja');
  caja.scrollTo({ left: (x + V + 0.5) * T * S.zoom - caja.clientWidth / 2, top: (y + V + 0.5) * T * S.zoom - caja.clientHeight / 2 });
}

function casillaDe(ev) {
  const l = $('#lienzo');
  const r = l.getBoundingClientRect();
  const x = Math.floor(((ev.clientX - r.left) / r.width) * l.width / T) - V;
  const y = Math.floor(((ev.clientY - r.top) / r.height) * l.height / T) - V;
  return S.isla && dentro(x, y) ? { x, y } : null;
}
function piezaDePaleta(ev) {
  if (!S.info) return null;
  const p = $('#paleta');
  const r = p.getBoundingClientRect();
  const col = Math.floor(((ev.clientX - r.left) / r.width) * p.width / T);
  const fila = Math.floor(((ev.clientY - r.top) / r.height) * p.height / T);
  const k = fila * S.info.columnas + col;
  return col >= 0 && col < S.info.columnas && k >= 0 && k < S.info.paleta.length ? S.info.paleta[k][0] : null;
}

function elegir(id, avisar = true) {
  S.sel = id;
  S.recientes = [id, ...S.recientes.filter((x) => x !== id)].slice(0, MAX_RECIENTES);
  if (S.herr !== 'pincel') ponerHerramienta('pincel');
  dibujarPaleta();
  dibujarElegida();
  if (avisar) pista(`Pieza ${hex(id)} (${comoEs(valorDe(id))}). Pinta en el mapa; con Shift, un rectángulo.`);
}

function ponerHerramienta(h) {
  S.herr = h;
  for (const b of document.querySelectorAll('#herramientas button')) b.classList.toggle('activo', b.dataset.herr === h);
  if (h === 'paredes') $('#ver-paredes').checked = true;
  pista(ayuda());
  dibujar();
}

function ayuda() {
  return {
    pincel: 'Pincel: clic o arrastra para pintar la pieza elegida; Shift + arrastrar pinta un rectángulo; clic derecho toma la pieza de esa casilla.',
    cuentagotas: 'Cuentagotas: clic en una casilla para tomar su pieza.',
    paredes: 'Paredes: clic en una casilla que se camina la vuelve pared y al revés (arrastra para varias; con Shift, un rectángulo).',
    borrar: 'Borrar: la casilla vuelve a como está en el diseño (arrastra o Shift + arrastrar).',
  }[S.herr];
}

const rectTrazo = () => {
  const t = S.trazo;
  if (!t?.rect) return null;
  const b = t.hasta ?? t.desde;
  return { x0: Math.min(t.desde.x, b.x), x1: Math.max(t.desde.x, b.x), y0: Math.min(t.desde.y, b.y), y1: Math.max(t.desde.y, b.y) };
};

// las casillas entre dos (para que arrastrar rápido no deje huecos)
function linea(a, b) {
  const out = [];
  let { x, y } = a;
  const dx = Math.abs(b.x - x), dy = -Math.abs(b.y - y), sx = x < b.x ? 1 : -1, sy = y < b.y ? 1 : -1;
  let err = dx + dy;
  for (;;) {
    out.push({ x, y });
    if (x === b.x && y === b.y) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x += sx; }
    if (e2 <= dx) { err += dx; y += sy; }
  }
  return out;
}

function aplicarEn(x, y) {
  if (!dentro(x, y)) return;
  const k = clave(x, y);
  if (S.herr === 'pincel') S.pintado.piezas[k] = S.sel;
  else if (S.herr === 'paredes') {
    const v = S.trazo.valor;
    if (colision(bloqueSinPared(x, y)) === v) delete S.pintado.paredes[k]; else S.pintado.paredes[k] = v;
  } else if (S.herr === 'borrar') { delete S.pintado.piezas[k]; delete S.pintado.paredes[k]; }
}

function tomar(x, y) {
  elegir(idEn(x, y), false);
  pista(`Tomaste la pieza ${hex(S.sel)} de (${x},${y}).`);
}

function alPresionar(ev) {
  const p = casillaDe(ev);
  if (!p || !S.info) return;
  if (ev.button === 2 || ev.altKey) { tomar(p.x, p.y); return; }
  if (ev.button !== 0) return;
  if (S.herr === 'cuentagotas') { tomar(p.x, p.y); return; }
  if (S.herr === 'pincel' && S.sel === null) { pista('Primero elige una pieza a la izquierda.'); return; }
  guardarDeshacer();
  $('#lienzo').setPointerCapture(ev.pointerId);
  S.trazo = { desde: p, ultimo: p, rect: ev.shiftKey, valor: S.herr === 'paredes' ? (pared(p.x, p.y) ? 0 : 1) : null };
  if (!S.trazo.rect) aplicarEn(p.x, p.y);
  dibujar();
}

function alMover(ev) {
  const p = casillaDe(ev);
  S.hover = p;
  if (S.trazo && p) {
    if (S.trazo.rect) S.trazo.hasta = p;
    else { for (const q of linea(S.trazo.ultimo, p)) aplicarEn(q.x, q.y); S.trazo.ultimo = p; }
  }
  if (p && !S.trazo) {
    const b = bloqueEn(p.x, p.y);
    const k = clave(p.x, p.y);
    const que = S.pintado.piezas[k] !== undefined ? 'pintada' : 'del diseño';
    pista(`(${p.x},${p.y}) · pieza ${hex(b & 0x3FF)} ${que} · ${comoEs(b)}${S.pintado.paredes[k] !== undefined ? ' (pared cambiada)' : ''}${pendiente(k) ? ' · sin aplicar' : ''}`);
  }
  dibujar();
}

function alSoltar() {
  if (!S.trazo) return;
  const r = rectTrazo();
  if (r) for (let y = r.y0; y <= r.y1; y++) for (let x = r.x0; x <= r.x1; x++) aplicarEn(x, y);
  S.trazo = null;
  // si no cambió nada, no queda en deshacer
  if (S.deshacer.at(-1) === JSON.stringify(S.pintado)) S.deshacer.pop();
  todo();
}

function alTeclear(ev) {
  if (ev.target instanceof HTMLInputElement) return;
  const ctrl = ev.ctrlKey || ev.metaKey;
  if (ctrl && ev.key.toLowerCase() === 's') { ev.preventDefault(); guardar(); return; }
  if (ctrl && ev.key.toLowerCase() === 'z' && !ev.shiftKey) { ev.preventDefault(); deshacer(); return; }
  if (ctrl && (ev.key.toLowerCase() === 'y' || (ev.key.toLowerCase() === 'z' && ev.shiftKey))) { ev.preventDefault(); rehacer(); return; }
  if (ctrl || ev.altKey) return;
  const h = { b: 'pincel', i: 'cuentagotas', w: 'paredes', e: 'borrar' }[ev.key.toLowerCase()];
  if (h) { ponerHerramienta(h); return; }
  if (ev.key === '+' || ev.key === '=') cambiarZoom(1);
  else if (ev.key === '-') cambiarZoom(-1);
  else if (ev.key === 'Escape' && S.trazo) { S.pintado = JSON.parse(S.deshacer.pop()); S.trazo = null; todo(); }
}

// ---------------------------------------------------------------- deshacer, guardar y aplicar

function guardarDeshacer() {
  S.deshacer.push(JSON.stringify(S.pintado));
  if (S.deshacer.length > MAX_DESHACER) S.deshacer.shift();
  S.rehacer = [];
}
function deshacer() {
  if (!S.deshacer.length) return;
  S.rehacer.push(JSON.stringify(S.pintado));
  S.pintado = JSON.parse(S.deshacer.pop());
  todo();
}
function rehacer() {
  if (!S.rehacer.length) return;
  S.deshacer.push(JSON.stringify(S.pintado));
  S.pintado = JSON.parse(S.rehacer.pop());
  todo();
}

const sucio = () => JSON.stringify(S.pintado) !== S.guardado;
function estado(texto, clase = '') { const e = $('#estado'); e.textContent = texto; e.className = clase || 'suave'; }
function estadoGuardado() {
  if (S.aplicando) return;
  if (sucio()) estado('Sin guardar', 'sucio');
  else estado('Guardado');
  $('#deshacer').disabled = !S.deshacer.length;
  $('#rehacer').disabled = !S.rehacer.length;
}
const pista = (t) => { $('#pista').textContent = t; };

async function enviar(url, metodo, cuerpo) {
  const r = await fetch(url, { method: metodo, headers: { 'Content-Type': 'application/json', 'X-Editor': '1' }, body: JSON.stringify(cuerpo) });
  let d = null;
  try { d = await r.json(); } catch { /* sin cuerpo */ }
  if (!r.ok) throw Object.assign(new Error(d?.error ?? `error ${r.status}`), { datos: d });
  return d;
}

async function guardar() {
  if (!S.isla) return false;
  try {
    const r = await enviar(`/api/islas/${S.isla.clave}/pintado`, 'PUT', S.pintado);
    S.pintado = r.pintado;
    S.guardado = JSON.stringify(S.pintado);
    S.avisosServidor = r.avisos ?? [];
    todo();
    return true;
  } catch (e) {
    estado(`No se guardó: ${e.message}`, 'error');
    return false;
  }
}

async function aplicar() {
  if (!S.isla || S.aplicando) return;
  if (!S.rom.existe) { estado('Falta tu ROM', 'error'); pista('Escribe a la derecha la ruta de tu ROM (.gba) y dale "Usar".'); $('#rom').focus(); return; }
  if (sucio() && !(await guardar())) return;
  S.aplicando = true;
  $('#aplicar').disabled = true;
  estado('Aplicando… (lee tu ROM y rehace la isla, tarda unos segundos)', 'sucio');
  $('#salida').textContent = '…';
  try {
    const r = await enviar(`/api/islas/${S.isla.clave}/aplicar`, 'POST', {});
    $('#salida').textContent = r.salida || 'Listo.';
    S.isla.paleta = true;
    S.aplicando = false;
    await recargar();
    estado('Aplicado. Reinicia el servidor del juego para jugar con la isla nueva.', 'ok');
    pista('Listo: la isla se rehízo con lo que pintaste. Reinicia el servidor del juego (:7395) para que lo use.');
  } catch (e) {
    $('#salida').textContent = e.datos?.salida || e.message;
    estado(`No se aplicó: ${e.message}`, 'error');
  } finally {
    S.aplicando = false;
    $('#aplicar').disabled = false;
  }
}

function ponerRom(rom) {
  S.rom = rom ?? { ruta: '', existe: false };
  if (S.rom.ruta && !$('#rom').value) $('#rom').value = S.rom.ruta;
  $('#rom-estado').textContent = S.rom.existe ? 'Lista.' : S.rom.ruta ? 'No encuentro ese archivo.' : 'Todavía no la has puesto.';
}
async function usarRom() {
  try { ponerRom(await enviar('/api/rom', 'PUT', { ruta: $('#rom').value })); } catch (e) { $('#rom-estado').textContent = e.message; }
}

iniciar();
