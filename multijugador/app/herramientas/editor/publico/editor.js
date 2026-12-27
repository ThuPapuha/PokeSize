// Editor de entrenadores: pones entrenadores de ruta y líderes sobre los mapas de Kanto, Johto o Hoenn y se guardan en
// proyectos/<nombre>.json (el servidor del juego los carga con --proyecto). Lo que se puede pisar lo decide el mismo
// archivo que usa el juego (reglas.js), así que lo que ves aquí es lo que pasa allá.
import { prepararMapa, puedePisar, celda, DIRECCIONES } from '/reglas.js';

const T = 16; // pixeles por casilla
const ZOOMS = [1, 2, 3, 4, 5];
const NOMBRES_ESTILO = { entrenador: 'Entrenador', malo: 'Villano', gimnasio: 'Gimnasio', rival: 'Rival', jefe: 'Jefe' };
const FLECHAS = { 1: '↓', 2: '↑', 3: '←', 4: '→' };

const $ = (s) => document.querySelector(s);
function el(tag, props = {}, ...hijos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k in e && typeof v !== 'string') e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const h of hijos.flat()) if (h !== null && h !== undefined && h !== false) e.append(h);
  return e;
}
const cargarImagen = (url) => new Promise((ok, mal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => mal(new Error(url)); i.src = url; });
const azar = (n) => Math.floor(Math.random() * n);

const E = {
  info: null, hoja: null, iconos: null,
  especies: new Map(), // id -> [id, nombre, num]
  porTexto: new Map(), // texto en minúsculas -> id
  movNombre: new Map(), movPorNombre: new Map(),
  aprende: new Map(), // especie -> Promise<Set>
  proyectos: [], nombre: null, proyecto: null, sucio: false, avisos: [],
  id: null, mapa: null, abajo: null, arriba: null, M: 0,
  sel: null, herr: 'elegir', zoom: 2, hover: null, arrastre: null,
};

// ---------------------------------------------------------------- arranque

async function iniciar() {
  try {
    E.info = await (await fetch('/api/info')).json();
    [E.hoja, E.iconos] = await Promise.all([cargarImagen('/datos/npcs.png'), cargarImagen('/datos/combate/iconos.png').catch(() => null)]);
  } catch (e) {
    pista(`No pude cargar los datos del juego (${e.message}). ¿Corriste el extractor con tu ROM?`);
    return;
  }
  const lista = $('#lista-especies');
  for (const s of E.info.especies) {
    E.especies.set(s[0], s);
    const texto = etiquetaEspecie(s[0]);
    E.porTexto.set(texto.toLowerCase(), s[0]);
    if (!E.porTexto.has(s[1].toLowerCase())) E.porTexto.set(s[1].toLowerCase(), s[0]);
    lista.append(el('option', { value: texto }));
  }
  for (const [id, n] of E.info.movs) { E.movNombre.set(id, n); E.movPorNombre.set(n.toLowerCase(), id); }
  const filtro = $('#filtro-region');
  filtro.append(el('option', { value: '' }, 'Todas las regiones'));
  for (const [k, r] of Object.entries(E.info.regiones)) {
    filtro.append(el('option', { value: k }, r.nombre));
    $('#nuevo-region').append(el('option', { value: k }, r.nombre));
  }
  enlazar();
  await cargarProyectos(localStorage.getItem('editor-proyecto'));
}

function enlazar() {
  $('#proyecto').addEventListener('change', (ev) => {
    if (E.sucio && !window.confirm('Tienes cambios sin guardar. ¿Cambiar de proyecto de todos modos?')) { ev.target.value = E.nombre; return; }
    abrirProyecto(ev.target.value);
  });
  $('#nuevo').addEventListener('click', () => {
    const r = E.proyecto?.region || Object.keys(E.info.regiones)[0] || '';
    $('#nuevo-region').value = r;
    $('#nuevo-nombre').value = E.proyectos.some((p) => p.nombre === r) ? '' : r;
    $('#nuevo-error').textContent = '';
    $('#dlg-nuevo').showModal();
  });
  $('#nuevo-region').addEventListener('change', (ev) => {
    const n = $('#nuevo-nombre');
    if (!n.value || Object.keys(E.info.regiones).includes(n.value)) n.value = E.proyectos.some((p) => p.nombre === ev.target.value) ? '' : ev.target.value;
  });
  $('#form-nuevo').addEventListener('submit', (ev) => {
    if (ev.submitter?.value !== 'crear') return;
    const nombre = $('#nuevo-nombre').value.trim();
    if (!/^[a-z0-9][a-z0-9-]{0,31}$/.test(nombre)) { ev.preventDefault(); $('#nuevo-error').textContent = 'Usa minúsculas, números y guiones.'; return; }
    if (E.proyectos.some((p) => p.nombre === nombre)) { ev.preventDefault(); $('#nuevo-error').textContent = 'Ya hay un proyecto con ese nombre.'; return; }
    crearProyecto(nombre, $('#nuevo-region').value);
  });
  $('#guardar').addEventListener('click', guardar);
  $('#buscar').addEventListener('input', pintarMapas);
  $('#filtro-region').addEventListener('change', pintarMapas);
  $('#solo-con').addEventListener('change', pintarMapas);
  for (const id of ['#ver-rejilla', '#ver-paso', '#ver-vista']) $(id).addEventListener('change', dibujar);
  $('#menos').addEventListener('click', () => cambiarZoom(-1));
  $('#mas').addEventListener('click', () => cambiarZoom(1));
  for (const b of document.querySelectorAll('#herramientas button')) b.addEventListener('click', () => ponerHerramienta(b.dataset.herr));
  const lienzo = $('#lienzo');
  lienzo.addEventListener('pointerdown', alPresionar);
  lienzo.addEventListener('pointermove', alMover);
  lienzo.addEventListener('pointerup', alSoltar);
  lienzo.addEventListener('pointerleave', () => { E.hover = null; dibujar(); });
  document.addEventListener('keydown', alTeclear);
  window.addEventListener('beforeunload', (ev) => { if (E.sucio) { ev.preventDefault(); ev.returnValue = ''; } });
}

// ---------------------------------------------------------------- proyectos

async function cargarProyectos(preferido) {
  E.proyectos = await (await fetch('/api/proyectos')).json();
  const sel = $('#proyecto');
  sel.replaceChildren(...E.proyectos.map((p) => el('option', { value: p.nombre }, `${p.nombre}${p.region ? ` (${E.info.regiones[p.region]?.nombre ?? p.region})` : ''}`)));
  if (!E.proyectos.length) {
    sel.append(el('option', { value: '' }, '(ninguno)'));
    pista('Todavía no tienes proyectos: pulsa "Nuevo proyecto".');
    pintarMapas();
    pintarFicha();
    return;
  }
  const nombre = E.proyectos.some((p) => p.nombre === preferido) ? preferido : E.proyectos[0].nombre;
  sel.value = nombre;
  await abrirProyecto(nombre);
}

async function abrirProyecto(nombre) {
  const r = await fetch(`/api/proyectos/${encodeURIComponent(nombre)}`);
  if (!r.ok) { pista(`No pude abrir el proyecto ${nombre}.`); return; }
  E.proyecto = normalizar(await r.json());
  E.nombre = nombre;
  E.sucio = false;
  E.avisos = [];
  E.sel = null;
  localStorage.setItem('editor-proyecto', nombre);
  const region = E.proyecto.region && E.info.regiones[E.proyecto.region] ? E.proyecto.region : '';
  $('#filtro-region').value = region;
  $('#region-proyecto').textContent = region ? `Base: ${E.info.regiones[region].nombre}` : '';
  estado('');
  pintarAvisos();
  pintarMapas();
  const inicio = region ? E.info.regiones[region].inicio : null;
  const actualVale = E.id && (!region || E.info.mapas.find(([id]) => id === E.id)?.[2] === region);
  if (!actualVale) await abrirMapa(E.proyecto.entrenadores[0]?.mapa ?? inicio ?? E.info.mapas[0]?.[0]);
  else { pintarLista(); pintarFicha(); dibujar(); }
}

function normalizar(p) {
  return {
    version: 1, nombre: p.nombre, region: p.region ?? null,
    entrenadores: Array.isArray(p.entrenadores) ? p.entrenadores : [],
    ocultos: p.ocultos && typeof p.ocultos === 'object' ? p.ocultos : {},
  };
}

async function crearProyecto(nombre, region) {
  E.proyecto = { version: 1, nombre, region: region || null, entrenadores: [], ocultos: {} };
  E.nombre = nombre;
  E.sucio = true;
  await guardar();
  await cargarProyectos(nombre);
}

async function guardar() {
  if (!E.proyecto || !E.nombre) return;
  estado('Guardando…');
  try {
    const r = await fetch(`/api/proyectos/${encodeURIComponent(E.nombre)}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Editor': '1' }, body: JSON.stringify(E.proyecto),
    });
    const j = await r.json();
    if (!r.ok) { estado(`No se guardó: ${j.error ?? r.status}`, true); return; }
    E.proyecto = normalizar(j.proyecto);
    E.avisos = j.avisos ?? [];
    E.sucio = false;
    if (E.sel?.tipo === 'ent' && !entPorClave(E.sel.clave)) E.sel = null;
    const hora = new Date().toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
    estado(`Guardado ${hora}${E.avisos.length ? ` · ${E.avisos.length} avisos` : ''}`);
    const p = E.proyectos.find((x) => x.nombre === E.nombre);
    if (p) Object.assign(p, contar(E.proyecto.entrenadores));
    pintarAvisos();
    pintarMapas();
    pintarLista();
    pintarFicha();
    dibujar();
  } catch (e) {
    estado(`No se guardó: ${e.message}`, true);
  }
}

const contar = (lista) => ({ entrenadores: lista.filter((e) => e.tipo !== 'lider').length, lideres: lista.filter((e) => e.tipo === 'lider').length });

// Los que puso herramientas/poblar.mjs (clave "auto-…") pasan a ser tuyos en cuanto les cambias algo: el script ya no
// los vuelve a hacer (cambian de clave, así que quien ya le había ganado lo puede retar otra vez)
const esAuto = (e) => typeof e?.clave === 'string' && e.clave.startsWith('auto-');

function cambio() {
  const sel = E.sel?.tipo === 'ent' ? entPorClave(E.sel.clave) : null;
  if (esAuto(sel)) {
    sel.clave = nuevaClave(sel.tipo);
    E.sel.clave = sel.clave;
    if (E.arrastre) E.arrastre.clave = sel.clave;
    $('#ficha .nota-auto')?.remove(); // sin volver a pintar la ficha: no se pierde lo que estás escribiendo
  }
  E.sucio = true;
  estado('Sin guardar', false, true);
  pintarMapas();
  pintarLista();
  dibujar();
}

function estado(texto, malo = false, sucio = false) {
  const s = $('#estado');
  s.textContent = texto;
  s.classList.toggle('sucio', sucio);
  s.classList.toggle('error', malo);
}
const pista = (t) => { $('#pista').textContent = t; };

function pintarAvisos() {
  const ul = $('#avisos');
  ul.replaceChildren(...(E.avisos.length ? E.avisos.map((a) => el('li', {}, a)) : [el('li', { class: 'suave' }, 'Nada por ahora.')]));
}

// ---------------------------------------------------------------- mapas

function pintarMapas() {
  const q = $('#buscar').value.trim().toLowerCase();
  const region = $('#filtro-region').value;
  const soloCon = $('#solo-con').checked;
  const porMapa = new Map();
  for (const e of E.proyecto?.entrenadores ?? []) {
    const c = porMapa.get(e.mapa) ?? { r: 0, l: 0 };
    if (e.tipo === 'lider') c.l++; else c.r++;
    porMapa.set(e.mapa, c);
  }
  const lista = E.info.mapas.filter(([id, nombre, r]) => (!region || r === region)
    && (!q || nombre.toLowerCase().includes(q) || id.startsWith(q)) && (!soloCon || porMapa.has(id)))
    .sort((a, b) => a[2].localeCompare(b[2]) || a[1].localeCompare(b[1], 'es', { numeric: true }) || a[0].localeCompare(b[0], 'es', { numeric: true }));
  const ul = $('#mapas');
  const items = [];
  let antes = null;
  for (const [id, nombre, r] of lista.slice(0, 1200)) {
    if (r !== antes && !region) { items.push(el('li', { class: 'titulo' }, E.info.regiones[r]?.nombre ?? r)); antes = r; }
    const c = porMapa.get(id);
    items.push(el('li', { class: id === E.id ? 'actual' : '', onclick: () => abrirMapa(id), title: `${nombre} (${id})` },
      el('span', {}, nombre),
      c?.r ? el('span', { class: 'cuenta' }, String(c.r)) : null,
      c?.l ? el('span', { class: 'cuenta lider' }, `★${c.l}`) : null,
      el('span', { class: 'id' }, id)));
  }
  if (!items.length) items.push(el('li', { class: 'suave' }, 'Ningún mapa.'));
  ul.replaceChildren(...items);
}

async function abrirMapa(id) {
  if (!id) return;
  pista('Cargando mapa…');
  try {
    const [m, abajo, arriba] = await Promise.all([
      fetch(`/datos/mapas/${id}.json`).then((r) => { if (!r.ok) throw new Error('sin mapa'); return r.json(); }),
      cargarImagen(`/datos/mapas/${id}-abajo.png`), cargarImagen(`/datos/mapas/${id}-arriba.png`),
    ]);
    E.mapa = prepararMapa(m);
    E.id = id;
    E.abajo = abajo;
    E.arriba = arriba;
    E.M = Number.isInteger(m.margen) ? m.margen : E.info.margen;
  } catch (e) {
    pista(`No pude abrir el mapa ${id}: ${e.message}`);
    return;
  }
  if (E.sel?.tipo === 'rom' || (E.sel?.tipo === 'ent' && entPorClave(E.sel.clave)?.mapa !== id)) E.sel = null;
  const lienzo = $('#lienzo');
  lienzo.width = E.abajo.width;
  lienzo.height = E.abajo.height;
  $('#nombre-mapa').textContent = `${E.mapa.nombre} · ${id} (${E.mapa.ancho}×${E.mapa.alto})`;
  aplicarZoom();
  pintarMapas();
  pintarLista();
  pintarFicha();
  dibujar();
  centrarEn(Math.floor(E.mapa.ancho / 2), Math.floor(E.mapa.alto / 2));
  pista(ayudaHerramienta());
}

function aplicarZoom() {
  const l = $('#lienzo');
  l.style.width = `${l.width * E.zoom}px`;
  l.style.height = `${l.height * E.zoom}px`;
  $('#zoom').textContent = `x${E.zoom}`;
}

function cambiarZoom(d) {
  const k = ZOOMS.indexOf(E.zoom);
  E.zoom = ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, k + d))];
  aplicarZoom();
  const e = E.sel?.tipo === 'ent' ? entPorClave(E.sel.clave) : null;
  if (e) centrarEn(e.x, e.y);
}

function centrarEn(x, y) {
  const caja = $('#lienzo-caja');
  caja.scrollTo({ left: (x + E.M + 0.5) * T * E.zoom - caja.clientWidth / 2, top: (y + E.M + 0.5) * T * E.zoom - caja.clientHeight / 2 });
}

// ---------------------------------------------------------------- quién está dónde

const aqui = () => (E.proyecto?.entrenadores ?? []).filter((e) => e.mapa === E.id);
const entPorClave = (k) => E.proyecto?.entrenadores.find((e) => e.clave === k) ?? null;
const ocultosAqui = () => new Set(E.proyecto?.ocultos[E.id] ?? []);
const entEn = (x, y) => aqui().find((e) => e.x === x && e.y === y) ?? null;
function romEn(x, y) { return E.mapa ? E.mapa.npcs.findIndex((n) => n && n.x === x && n.y === y) : -1; }

// ¿Hay alguien (que se vea) parado en (x, y)? Sin contar a `excepto`
function ocupada(x, y, excepto = null) {
  const ocultos = ocultosAqui();
  if (E.mapa.npcs.some((n, i) => n && !ocultos.has(i) && n.x === x && n.y === y)) return true;
  return aqui().some((e) => e !== excepto && e.x === x && e.y === y);
}

// ¿Se puede parar alguien ahí? (igual que el servidor: suelo, sin puertas ni salidas, sin nadie)
function casillaValida(x, y, excepto = null) {
  const m = E.mapa;
  if (!m || x < 0 || y < 0 || x >= m.ancho || y >= m.alto) return false;
  if (!puedePisar(m, x, y, 0)) return false;
  if ((m.warps || []).some((w) => w && w.x === x && w.y === y)) return false;
  return !ocupada(x, y, excepto);
}

const elevacion = (x, y) => { const e = celda(E.mapa, x, y) & 15; return e === 15 ? 0 : e; };

// Las casillas que ve (como servidor/entrenadores.mjs: hasta `vista`, se corta con paredes, escalones o alguien)
function casillasQueVe(e, dir) {
  const [dx, dy] = DIRECCIONES[dir] ?? [0, 0];
  const r = [];
  for (let k = 1; k <= (e.vista ?? 0); k++) {
    const cx = e.x + dx * k, cy = e.y + dy * k;
    if (!puedePisar(E.mapa, cx, cy, elevacion(e.x, e.y)) || ocupada(cx, cy, e)) break;
    r.push([cx, cy]);
  }
  return r;
}

// ---------------------------------------------------------------- dibujo

function dibujar() {
  const l = $('#lienzo'), g = l.getContext('2d');
  g.imageSmoothingEnabled = false;
  g.clearRect(0, 0, l.width, l.height);
  if (!E.mapa) return;
  const m = E.mapa, M = E.M;
  const px = (x) => (x + M) * T, py = (y) => (y + M) * T;
  g.drawImage(E.abajo, 0, 0);
  const ocultos = ocultosAqui();
  m.npcs.forEach((n, i) => {
    if (!n) return;
    g.globalAlpha = ocultos.has(i) ? 0.3 : 1;
    dibujarSprite(g, n.s, px(n.x), py(n.y), n.dir);
    g.globalAlpha = 1;
  });
  const arrastrado = E.arrastre?.mueve ? entPorClave(E.arrastre.clave) : null;
  for (const e of aqui()) {
    if (e === arrastrado) continue;
    dibujarSprite(g, e.s, px(e.x), py(e.y), e.dir);
  }
  g.drawImage(E.arriba, 0, 0);
  // dónde no se camina
  if ($('#ver-paso').checked) {
    g.fillStyle = 'rgba(220, 40, 40, 0.28)';
    for (let y = 0; y < m.alto; y++) for (let x = 0; x < m.ancho; x++) if (!puedePisar(m, x, y, 0)) g.fillRect(px(x), py(y), T, T);
  }
  // lo que ve cada uno
  if ($('#ver-vista').checked) {
    for (const e of aqui()) {
      const sel = E.sel?.tipo === 'ent' && E.sel.clave === e.clave;
      g.fillStyle = sel ? 'rgba(255, 140, 0, 0.5)' : 'rgba(255, 220, 0, 0.22)';
      for (const d of e.alerta ? [1, 2, 3, 4] : e.mov === 'mirar' ? e.dirs ?? [1, 2, 3, 4] : [e.dir]) for (const [x, y] of casillasQueVe(e, d)) g.fillRect(px(x) + 1, py(y) + 1, T - 2, T - 2);
    }
  }
  // fuera del mapa (lo de los mapas de al lado), más oscuro
  g.fillStyle = 'rgba(7, 10, 20, 0.6)';
  g.fillRect(0, 0, l.width, py(0));
  g.fillRect(0, py(m.alto), l.width, l.height - py(m.alto));
  g.fillRect(0, py(0), px(0), m.alto * T);
  g.fillRect(px(m.ancho), py(0), l.width - px(m.ancho), m.alto * T);
  if ($('#ver-rejilla').checked) {
    g.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    g.lineWidth = 1;
    g.beginPath();
    for (let x = 0; x <= m.ancho; x++) { g.moveTo(px(x) + 0.5, py(0)); g.lineTo(px(x) + 0.5, py(m.alto)); }
    for (let y = 0; y <= m.alto; y++) { g.moveTo(px(0), py(y) + 0.5); g.lineTo(px(m.ancho), py(y) + 0.5); }
    g.stroke();
  }
  // marcas: azul entrenador, amarillo líder, rojo sin equipo; los NPCs ocultos, tachados
  for (const e of aqui()) {
    g.fillStyle = !e.equipo?.length ? '#ff6b6b' : e.tipo === 'lider' ? '#ffcb3d' : '#4fd1ff';
    g.fillRect(px(e.x), py(e.y), 5, 5);
    g.strokeStyle = '#0d1324';
    g.strokeRect(px(e.x) + 0.5, py(e.y) + 0.5, 5, 5);
  }
  g.strokeStyle = '#ff6b6b';
  g.lineWidth = 2;
  m.npcs.forEach((n, i) => {
    if (!n || !ocultos.has(i)) return;
    g.beginPath();
    g.moveTo(px(n.x) + 3, py(n.y) + 3); g.lineTo(px(n.x) + T - 3, py(n.y) + T - 3);
    g.moveTo(px(n.x) + T - 3, py(n.y) + 3); g.lineTo(px(n.x) + 3, py(n.y) + T - 3);
    g.stroke();
  });
  // lo elegido, lo que arrastras y dónde está el ratón
  const marco = (x, y, color) => { g.strokeStyle = color; g.lineWidth = 2; g.strokeRect(px(x) + 1, py(y) + 1, T - 2, T - 2); };
  if (E.sel?.tipo === 'ent') { const e = entPorClave(E.sel.clave); if (e?.mapa === E.id && e !== arrastrado) marco(e.x, e.y, '#ffcb3d'); }
  if (E.sel?.tipo === 'rom') { const n = m.npcs[E.sel.i]; if (n) marco(n.x, n.y, '#c38bff'); }
  if (arrastrado && E.hover) {
    const [x, y] = E.hover;
    g.globalAlpha = 0.75;
    dibujarSprite(g, arrastrado.s, px(x), py(y), arrastrado.dir);
    g.globalAlpha = 1;
    marco(x, y, casillaValida(x, y, arrastrado) ? '#6be38f' : '#ff6b6b');
  } else if (E.hover) {
    const [x, y] = E.hover;
    const poniendo = E.herr !== 'elegir';
    marco(x, y, poniendo ? (casillaValida(x, y) ? '#6be38f' : '#ff6b6b') : 'rgba(255,255,255,0.7)');
  }
}

// Un sprite de datos/npcs.png parado en la casilla cuya esquina es (x, y), mirando hacia dir
function dibujarSprite(g, s, x, y, dir) {
  const sp = E.info.sprites[s];
  if (!sp || !E.hoja) return;
  const f = sp.n === 1 ? 0 : [0, 0, 1, 2, 2][dir] ?? 0;
  const dx = x + 8 - sp.w / 2, dy = y + 16 - sp.h;
  if (dir === 4 && sp.n > 1) {
    g.save();
    g.translate(dx + sp.w, dy);
    g.scale(-1, 1);
    g.drawImage(E.hoja, f * sp.w, sp.y, sp.w, sp.h, 0, 0, sp.w, sp.h);
    g.restore();
  } else g.drawImage(E.hoja, f * sp.w, sp.y, sp.w, sp.h, dx, dy, sp.w, sp.h);
}

function lienzoSprite(s, escala = 2) {
  const sp = E.info.sprites[s];
  const c = el('canvas', { width: sp?.w ?? 16, height: sp?.h ?? 32 });
  c.style.width = `${(sp?.w ?? 16) * escala}px`;
  c.style.height = `${(sp?.h ?? 32) * escala}px`;
  if (sp) c.getContext('2d').drawImage(E.hoja, 0, sp.y, sp.w, sp.h, 0, 0, sp.w, sp.h);
  return c;
}

function lienzoIcono(sp) {
  const c = el('canvas', { width: 32, height: 32 });
  if (E.iconos && Number.isInteger(sp) && sp > 0) c.getContext('2d').drawImage(E.iconos, (sp % 32) * 32, Math.floor(sp / 32) * 32, 32, 32, 0, 0, 32, 32);
  return c;
}

// ---------------------------------------------------------------- ratón y teclado

function casillaDe(ev) {
  const l = $('#lienzo');
  const r = l.getBoundingClientRect();
  const x = Math.floor(((ev.clientX - r.left) / r.width) * l.width / T) - E.M;
  const y = Math.floor(((ev.clientY - r.top) / r.height) * l.height / T) - E.M;
  return [x, y];
}

function alPresionar(ev) {
  if (!E.mapa || !E.proyecto || ev.button !== 0) return;
  const [x, y] = casillaDe(ev);
  if (E.herr !== 'elegir') {
    if (!casillaValida(x, y)) { pista('Ahí no se puede parar nadie (pared, agua, puerta, salida u otro NPC).'); return; }
    crear(E.herr, x, y);
    ponerHerramienta('elegir');
    return;
  }
  const e = entEn(x, y);
  if (e) {
    E.sel = { tipo: 'ent', clave: e.clave };
    E.arrastre = { clave: e.clave, x0: x, y0: y, mueve: false };
    $('#lienzo').setPointerCapture(ev.pointerId);
  } else {
    const i = romEn(x, y);
    E.sel = i >= 0 ? { tipo: 'rom', i } : null;
  }
  pintarLista();
  pintarFicha();
  dibujar();
}

function alMover(ev) {
  if (!E.mapa) return;
  const [x, y] = casillaDe(ev);
  const dentro = x >= 0 && y >= 0 && x < E.mapa.ancho && y < E.mapa.alto;
  const antes = E.hover;
  E.hover = dentro ? [x, y] : null;
  if (E.arrastre && dentro && (x !== E.arrastre.x0 || y !== E.arrastre.y0)) E.arrastre.mueve = true;
  if (antes?.[0] !== E.hover?.[0] || antes?.[1] !== E.hover?.[1]) {
    dibujar();
    if (E.hover && !E.arrastre) pista(descripcionCasilla(x, y));
  }
}

function alSoltar() {
  const a = E.arrastre;
  E.arrastre = null;
  if (!a?.mueve || !E.hover) { dibujar(); return; }
  const e = entPorClave(a.clave);
  const [x, y] = E.hover;
  if (e && casillaValida(x, y, e)) {
    e.x = x; e.y = y;
    pista(`${e.nombre} ahora está en (${x}, ${y}).`);
    cambio();
    pintarFicha();
  } else {
    pista('Ahí no se puede parar nadie.');
    dibujar();
  }
}

function descripcionCasilla(x, y) {
  const e = entEn(x, y);
  if (e) return `${e.tipo === 'lider' ? 'Líder' : 'Entrenador'}: ${e.nombre} (${x}, ${y}). Arrástralo para moverlo.`;
  const i = romEn(x, y);
  if (i >= 0) return `NPC de la ROM #${i}${E.mapa.npcs[i].entrenador ? ' (en la ROM era entrenador)' : ''} en (${x}, ${y}). Clic para ocultarlo en tu proyecto.`;
  if (E.herr !== 'elegir') return casillaValida(x, y) ? `Clic para poner aquí al ${E.herr === 'lider' ? 'líder' : 'entrenador'} (${x}, ${y}).` : `(${x}, ${y}): ahí no se puede parar nadie.`;
  return `(${x}, ${y})${puedePisar(E.mapa, x, y, 0) ? '' : ' · no se camina'}`;
}

function alTeclear(ev) {
  if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 's') { ev.preventDefault(); guardar(); return; }
  if (ev.target.closest?.('input, textarea, select, dialog')) return;
  const e = E.sel?.tipo === 'ent' ? entPorClave(E.sel.clave) : null;
  if (ev.key === 'Escape') { ponerHerramienta('elegir'); E.sel = null; pintarLista(); pintarFicha(); dibujar(); }
  else if ((ev.key === 'Delete' || ev.key === 'Backspace') && e) { ev.preventDefault(); borrar(e); }
  else if (ev.key.toLowerCase() === 'r' && e) { e.dir = [0, 3, 4, 2, 1][e.dir]; cambio(); pintarFicha(); }
  else if (ev.key === '+' || ev.key === '=') cambiarZoom(1);
  else if (ev.key === '-') cambiarZoom(-1);
}

function ponerHerramienta(h) {
  E.herr = h;
  for (const b of document.querySelectorAll('#herramientas button')) b.classList.toggle('activo', b.dataset.herr === h);
  $('#lienzo').classList.toggle('poniendo', h !== 'elegir');
  pista(ayudaHerramienta());
  dibujar();
}

function ayudaHerramienta() {
  if (!E.proyecto) return 'Primero crea o elige un proyecto.';
  if (E.herr === 'ruta') return 'Clic en una casilla libre (verde) para poner al entrenador. Esc para cancelar.';
  if (E.herr === 'lider') return 'Clic en una casilla libre (verde) para poner al líder. Esc para cancelar.';
  return 'Clic en alguien para elegirlo; arrástralo para moverlo. R lo gira, Supr lo borra, Ctrl+S guarda.';
}

// ---------------------------------------------------------------- crear, borrar

const nuevaClave = (tipo) => `${tipo === 'lider' ? 'lider' : 'ent'}-${Date.now().toString(36)}${azar(1296).toString(36).padStart(2, '0')}`;
const claseDe = (s) => E.info.clases[E.info.sprites[s]?.g] ?? '';

// El primer sprite con esa clase (JOVEN para entrenadores, CABALLERO para líderes) o el primero que camine
function spriteInicial(tipo) {
  const quiero = tipo === 'lider' ? ['CABALLERO', 'EXPERTO', 'BELLEZA'] : ['JOVEN', 'CHICA', 'CAMPISTA'];
  for (const c of quiero) {
    const i = E.info.sprites.findIndex((sp) => sp.n > 1 && E.info.clases[sp.g] === c);
    if (i >= 0) return i;
  }
  return Math.max(0, E.info.sprites.findIndex((sp) => sp.n > 1));
}

// Para empezar: Pokémon de la hierba de este mapa, al nivel más alto de la zona (así va con la ruta)
function equipoSugerido(tipo) {
  const ranuras = (E.mapa.encuentros?.ranuras ?? []).filter((r) => E.especies.has(r[2]));
  if (!ranuras.length) return [];
  const tope = Math.max(...ranuras.map((r) => r[1]));
  const especies = [...new Set(ranuras.map((r) => r[2]))];
  const r = [];
  for (let k = 0; k < (tipo === 'lider' ? 3 : 2) && especies.length; k++) {
    const [sp] = especies.splice(azar(especies.length), 1);
    r.push({ especie: sp, nivel: Math.min(100, tope + (tipo === 'lider' ? 3 + k : k)) });
  }
  return r;
}

function crear(tipo, x, y) {
  const lider = tipo === 'lider';
  const s = spriteInicial(tipo);
  const lideres = E.proyecto.entrenadores.filter((e) => e.tipo === 'lider').length;
  const e = {
    clave: nuevaClave(tipo), tipo: lider ? 'lider' : 'ruta', mapa: E.id, x, y, s, dir: 1, mov: 'quieto',
    vista: lider ? 0 : 4, nombre: lider ? 'LÍDER' : claseDe(s) || 'ENTRENADOR', estilo: lider ? 'gimnasio' : 'entrenador',
    reto: lider ? ['¡Bienvenido a mi gimnasio! Muéstrame qué tan fuerte eres.'] : ['¡Nuestras miradas se cruzaron! ¡A pelear!'],
    vencido: lider ? ['¡Increíble! Te ganaste esta medalla.'] : ['¡Qué fuerte eres!'],
    equipo: equipoSugerido(tipo),
    ...(lider ? { medalla: `MEDALLA ${lideres + 1}`, requiere: lideres } : {}),
  };
  E.proyecto.entrenadores.push(e);
  E.sel = { tipo: 'ent', clave: e.clave };
  cambio();
  pintarFicha();
  pista(`${lider ? 'Líder' : 'Entrenador'} puesto en (${x}, ${y}). Ponle nombre y equipo a la derecha.`);
  $('#ficha input[name=nombre]')?.focus();
}

function borrar(e) {
  E.proyecto.entrenadores = E.proyecto.entrenadores.filter((o) => o !== e);
  E.sel = null;
  pista(`Se quitó a ${e.nombre} (guarda para que quede).`);
  cambio();
  pintarFicha();
}

// ---------------------------------------------------------------- lista y ficha (panel derecho)

function pintarLista() {
  const ul = $('#lista');
  const lista = aqui();
  ul.replaceChildren(...(lista.length ? lista.map((e) => el('li', {
    class: E.sel?.tipo === 'ent' && E.sel.clave === e.clave ? 'sel' : '',
    onclick: () => { E.sel = { tipo: 'ent', clave: e.clave }; centrarEn(e.x, e.y); pintarLista(); pintarFicha(); dibujar(); },
  },
  el('span', { class: `marca${e.tipo === 'lider' ? ' lider' : ''}${e.equipo?.length ? '' : ' incompleto'}` }),
  el('span', {}, e.nombre),
  el('span', { class: 'resumen' }, e.equipo?.length ? e.equipo.map((p) => `${E.especies.get(p.especie)?.[1] ?? '?'} ${p.nivel}`).join(', ') : 'sin equipo'),
  )) : [el('li', { class: 'suave' }, E.mapa ? 'Nadie todavía. Usa "+ Entrenador" o "+ Líder".' : '—')]));
}

function pintarFicha() {
  const f = $('#ficha');
  if (!E.proyecto) { f.replaceChildren(ayudaProbar()); return; }
  if (E.sel?.tipo === 'rom') { f.replaceChildren(...fichaRom(E.sel.i).filter(Boolean)); return; }
  const e = E.sel?.tipo === 'ent' ? entPorClave(E.sel.clave) : null;
  f.replaceChildren(...(e ? fichaEntrenador(e) : [ayudaProbar()]).filter(Boolean)); // sin null: saldría el texto "null"
}

function ayudaProbar() {
  const r = E.proyecto?.region;
  const puerto = { kanto: 7391, johto: 7392, hoenn: 7393 }[r];
  return el('div', { class: 'ayuda' },
    el('strong', {}, 'Cómo probarlo'),
    el('ol', {},
      el('li', {}, 'Pon entrenadores y líderes, ponles equipo y pulsa Guardar.'),
      el('li', {}, E.nombre && r && E.nombre === r
        ? `Reinicia el servidor de ${E.info.regiones[r]?.nombre ?? r} (puerto ${puerto ?? '?'}): carga proyectos/${E.nombre}.json solo.`
        : `Arranca el servidor de la región con --proyecto proyectos/${E.nombre ?? '<nombre>'}.json.`),
      el('li', {}, 'Entra (con cuenta se guarda a quién venciste y tus medallas). Escribe /medallas en el chat para verlas.')),
    el('p', {}, 'Los entrenadores te ven y caminan hacia ti; los líderes solo pelean si les hablas (vista 0) y dan su medalla.'));
}

function fichaRom(i) {
  const n = E.mapa?.npcs[i];
  if (!n) return [ayudaProbar()];
  const ocultos = ocultosAqui();
  const texto = (n.textos?.[0] ?? '').replace(/[\n\f]/g, ' ').slice(0, 160);
  const caja = el('input', {
    type: 'checkbox', checked: ocultos.has(i),
    onchange: (ev) => {
      const s = ocultosAqui();
      if (ev.target.checked) s.add(i); else s.delete(i);
      if (s.size) E.proyecto.ocultos[E.id] = [...s].sort((a, b) => a - b); else delete E.proyecto.ocultos[E.id];
      cambio();
    },
  });
  return [
    el('h3', {}, `NPC de la ROM #${i}`),
    el('div', { class: 'sprite-boton' }, lienzoSprite(n.s), el('span', { class: 'suave' }, `${claseDe(n.s) || 'NPC'}${n.entrenador ? ' · en la ROM era entrenador (aquí solo habla)' : ''}`)),
    texto ? el('p', { class: 'chico' }, `"${texto}${(n.textos?.[0] ?? '').length > 160 ? '…' : ''}"`) : null,
    el('label', { class: 'chico' }, caja, ' Ocultarlo en mi proyecto (no sale ni estorba)'),
  ];
}

function fila(etiqueta, ...cosas) { return el('div', { class: 'fila' }, el('span', {}, etiqueta), el('span', {}, ...cosas)); }
const paginas = (lista) => (lista ?? []).join('\n\n');
const dePaginas = (t) => t.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);

function fichaEntrenador(e) {
  const lider = e.tipo === 'lider';
  const cambiar = (k, v, redibujarFicha = false) => { e[k] = v; cambio(); if (redibujarFicha) pintarFicha(); };
  const nombre = el('input', { name: 'nombre', value: e.nombre, maxlength: 24, oninput: (ev) => cambiar('nombre', ev.target.value) });
  const tipo = el('select', { onchange: (ev) => {
    e.tipo = ev.target.value;
    if (e.tipo === 'lider') { e.vista = 0; e.estilo = 'gimnasio'; e.medalla ??= 'MEDALLA'; e.requiere ??= 0; } else { e.vista = Math.max(e.vista, 4); e.estilo = 'entrenador'; delete e.medalla; delete e.requiere; }
    cambio(); pintarFicha();
  } }, el('option', { value: 'ruta', selected: !lider }, 'Entrenador de ruta'), el('option', { value: 'lider', selected: lider }, 'Líder de gimnasio'));
  const sprite = el('button', { type: 'button', class: 'sprite-boton', onclick: () => elegirSprite(e) }, lienzoSprite(e.s), el('span', {}, claseDe(e.s) || 'Cambiar'));
  const dirs = el('span', { class: 'botones dirs' }, ...[1, 3, 2, 4].map((d) => el('button', {
    type: 'button', class: e.dir === d ? 'activo' : '', title: ['', 'abajo', 'arriba', 'izquierda', 'derecha'][d],
    onclick: () => cambiar('dir', d, true),
  }, FLECHAS[d])));
  const gira = el('input', { type: 'checkbox', checked: e.mov === 'mirar', onchange: (ev) => {
    e.mov = ev.target.checked ? 'mirar' : 'quieto';
    if (e.mov === 'mirar') e.dirs ??= [1, 2, 3, 4]; else delete e.dirs;
    cambio(); pintarFicha();
  } });
  const haciaDonde = e.mov === 'mirar' ? el('span', { class: 'botones dirs' }, ...[1, 3, 2, 4].map((d) => el('button', {
    type: 'button', class: e.dirs?.includes(d) ? 'activo' : '',
    onclick: () => {
      const s = new Set(e.dirs ?? []);
      if (s.has(d)) { if (s.size > 2) s.delete(d); } else s.add(d);
      e.dirs = [...s].sort();
      cambio(); pintarFicha();
    },
  }, FLECHAS[d]))) : null;
  const alerta = el('input', { type: 'checkbox', checked: e.alerta === true, onchange: (ev) => {
    if (ev.target.checked) e.alerta = true; else delete e.alerta;
    cambio(); pintarFicha(); dibujar();
  } });
  const vista = el('input', { type: 'number', min: 0, max: E.info.vistaMax, value: e.vista, onchange: (ev) => {
    const v = Math.max(0, Math.min(E.info.vistaMax, Math.round(Number(ev.target.value) || 0)));
    ev.target.value = v;
    cambiar('vista', v);
  } });
  const estilo = el('select', { onchange: (ev) => cambiar('estilo', ev.target.value) },
    ...E.info.estilos.map((s) => el('option', { value: s, selected: e.estilo === s }, NOMBRES_ESTILO[s] ?? s)));
  const reto = el('textarea', { rows: 3, oninput: (ev) => cambiar('reto', dePaginas(ev.target.value)) });
  reto.value = paginas(e.reto);
  const vencido = el('textarea', { rows: 2, oninput: (ev) => cambiar('vencido', dePaginas(ev.target.value)) });
  vencido.value = paginas(e.vencido);
  const partes = [
    el('h3', {}, `${lider ? '★ Líder' : 'Entrenador'} en (${e.x}, ${e.y})`),
    ...(esAuto(e) ? [el('p', { class: 'ayuda nota-auto' }, 'Automático (lo puso herramientas/poblar.mjs). Si le cambias algo pasa a ser tuyo y el script ya no lo toca.')] : []),
    fila('Nombre', nombre),
    fila('Tipo', tipo),
    fila('Cómo se ve', sprite),
    fila('Mira hacia', dirs),
    fila('Voltea solo', gira, haciaDonde ? el('span', { class: 'chico suave' }, ' hacia: ') : null, haciaDonde),
    ...(lider ? [] : [fila('Atento', alerta, el('span', { class: 'chico suave' }, ' te ve por cualquier lado y se voltea'))]),
    fila('Ve (casillas)', vista, el('span', { class: 'chico suave' }, e.vista === 0 ? ' solo pelea si le hablas' : ' te ve y camina hacia ti')),
    e.vista > 0 && E.mapa && e.mapa === E.id && !(e.mov === 'mirar' ? e.dirs ?? [1, 2, 3, 4] : [e.dir]).some((d) => casillasQueVe(e, d).length)
      ? el('p', { class: 'chico error' }, 'Hacia donde mira no ve ninguna casilla (pared, escalón o alguien enfrente): gíralo o muévelo.') : null,
    fila('Música', estilo),
  ];
  if (lider) {
    partes.push(
      fila('Medalla', el('input', { value: e.medalla ?? '', maxlength: 30, oninput: (ev) => cambiar('medalla', ev.target.value) })),
      fila('Pide medallas', el('input', { type: 'number', min: 0, max: 50, value: e.requiere ?? 0, onchange: (ev) => {
        const v = Math.max(0, Math.min(50, Math.round(Number(ev.target.value) || 0)));
        ev.target.value = v;
        cambiar('requiere', v);
      } }), el('span', { class: 'chico suave' }, ' para dejarte pelear')),
    );
  }
  partes.push(
    el('label', { class: 'fila arriba' }, el('span', {}, 'Al retarte'), reto),
    el('label', { class: 'fila arriba' }, el('span', {}, 'Al perder'), vencido),
    el('p', { class: 'chico suave' }, 'Deja una línea en blanco para pasar a otra página del cuadro de texto.'),
    el('h2', {}, `Equipo (${e.equipo.length}/6)`),
    equipo(e),
    el('div', { class: 'botones' },
      el('button', { type: 'button', onclick: () => centrarEn(e.x, e.y) }, 'Ver en el mapa'),
      el('button', { type: 'button', class: 'peligro', onclick: () => borrar(e) }, 'Borrar')),
  );
  return partes;
}

// ---------------------------------------------------------------- equipo

const etiquetaEspecie = (id) => { const s = E.especies.get(id); return s ? `${s[1]} #${id}` : ''; };
function especieDeTexto(t) {
  const v = t.trim().toLowerCase();
  if (!v) return null;
  const m = /#(\d+)\s*$/.exec(v);
  if (m && E.especies.has(Number(m[1]))) return Number(m[1]);
  return E.porTexto.get(v) ?? null;
}

function aprendeDe(sp) {
  if (!E.aprende.has(sp)) E.aprende.set(sp, fetch(`/api/aprende/${sp}`).then((r) => (r.ok ? r.json() : [])).then((l) => new Set(l)).catch(() => new Set()));
  return E.aprende.get(sp);
}

// La lista de movimientos que aprende una especie (para sugerir al escribir)
async function listaMovs(sp) {
  const id = `movs-${sp}`;
  if (!document.getElementById(id)) {
    const dl = el('datalist', { id });
    document.body.append(dl);
    const set = await aprendeDe(sp);
    dl.replaceChildren(...[...set].map((m) => E.movNombre.get(m)).filter(Boolean).sort((a, b) => a.localeCompare(b, 'es')).map((n) => el('option', { value: n })));
  }
  return id;
}

function equipo(e) {
  const caja = el('div', { class: 'equipo' });
  e.equipo.forEach((p, k) => caja.append(filaPokemon(e, p, k)));
  if (e.equipo.length < 6) {
    caja.append(el('button', { type: 'button', onclick: () => {
      const ultimo = e.equipo[e.equipo.length - 1];
      const sug = equipoSugerido(e.tipo)[0];
      e.equipo.push({ especie: sug?.especie ?? ultimo?.especie ?? E.info.especies[0][0], nivel: ultimo?.nivel ?? sug?.nivel ?? 5 });
      cambio(); pintarFicha();
    } }, '+ Añadir Pokémon'));
  }
  if (!e.equipo.length) caja.append(el('p', { class: 'chico error' }, 'Sin equipo no sale en el juego.'));
  return caja;
}

function filaPokemon(e, p, k) {
  const icono = lienzoIcono(p.especie);
  const especie = el('input', { list: 'lista-especies', value: etiquetaEspecie(p.especie), placeholder: 'Pokémon', title: 'Escribe para buscar' });
  const nivel = el('input', { type: 'number', min: 1, max: 100, value: p.nivel, title: 'Nivel' });
  const movs = el('div', { class: 'movs' });
  const quitar = el('button', { type: 'button', title: 'Quitar', onclick: () => { e.equipo.splice(k, 1); cambio(); pintarFicha(); } }, '×');
  const pintarMovs = async () => {
    const id = await listaMovs(p.especie);
    const sabe = await aprendeDe(p.especie);
    const entradas = [0, 1, 2, 3].map((i) => {
      const inp = el('input', { list: id, placeholder: i === 0 ? 'Movimientos (vacío: los de su nivel)' : 'Movimiento', value: E.movNombre.get(p.movs?.[i]) ?? '' });
      inp.addEventListener('change', () => {
        const lista = entradas.map((x) => x.value.trim()).filter(Boolean).map((n) => E.movPorNombre.get(n.toLowerCase()));
        let bien = true;
        entradas.forEach((x) => {
          const mv = E.movPorNombre.get(x.value.trim().toLowerCase());
          const malo = Boolean(x.value.trim()) && !(mv && sabe.has(mv));
          x.classList.toggle('malo', malo);
          if (malo) bien = false;
        });
        if (!bien) { pista('Hay movimientos que no existen o que ese Pokémon no aprende (en rojo).'); return; }
        const ids = [...new Set(lista)];
        if (ids.length) p.movs = ids; else delete p.movs;
        cambio();
      });
      return inp;
    });
    movs.replaceChildren(...entradas);
  };
  especie.addEventListener('change', async () => {
    const sp = especieDeTexto(especie.value);
    especie.classList.toggle('malo', sp === null);
    if (sp === null) { pista('Ese Pokémon no existe; elige uno de la lista.'); return; }
    if (sp !== p.especie) { delete p.objeto; delete p.truco; delete p.naturaleza; delete p.habilidad; } // lo pensado era para el otro
    p.especie = sp;
    especie.value = etiquetaEspecie(sp);
    icono.replaceWith(lienzoIcono(sp));
    if (p.movs) {
      const sabe = await aprendeDe(sp);
      p.movs = p.movs.filter((m) => sabe.has(m));
      if (!p.movs.length) delete p.movs;
    }
    cambio();
    pintarFicha();
  });
  nivel.addEventListener('change', () => {
    const v = Math.max(1, Math.min(100, Math.round(Number(nivel.value) || 1)));
    nivel.value = v;
    p.nivel = v;
    cambio();
  });
  pintarMovs();
  return el('div', { class: 'pk' }, icono, especie, nivel, quitar, movs);
}

// ---------------------------------------------------------------- elegir sprite

function elegirSprite(e) {
  const rejilla = $('#rejilla-sprites');
  const botones = [];
  E.info.sprites.forEach((sp, i) => {
    if (sp.w > 32 || sp.h > 32) return; // los grandes son Pokémon u objetos
    const clase = E.info.clases[sp.g] ?? '';
    botones.push(el('button', {
      type: 'button', class: i === e.s ? 'sel' : '', title: clase ? `${clase} (gráfico ${sp.g})` : `Gráfico ${sp.g}`,
      onclick: () => {
        const antes = claseDe(e.s);
        e.s = i;
        delete e.g; // (el de la ROM: manda sobre s)
        // si el nombre era solo la clase de antes (o nada), se cambia por la nueva
        const nueva = claseDe(i);
        if (nueva && (!e.nombre || e.nombre === antes || e.nombre === 'ENTRENADOR')) e.nombre = nueva;
        else if (nueva && antes && e.nombre.startsWith(`${antes} `)) e.nombre = `${nueva}${e.nombre.slice(antes.length)}`;
        $('#dlg-sprites').close();
        cambio();
        pintarFicha();
      },
    }, lienzoSprite(i, 2), el('span', {}, clase || `#${sp.g}`)));
  });
  rejilla.replaceChildren(...botones);
  $('#dlg-sprites').showModal();
  rejilla.querySelector('.sel')?.scrollIntoView({ block: 'center' });
}

iniciar();
