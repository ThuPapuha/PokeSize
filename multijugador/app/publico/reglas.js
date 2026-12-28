// Reglas compartidas: este mismo archivo lo usan el navegador y el servidor,
// así los dos deciden igual dónde se puede caminar.

// 1 abajo, 2 arriba, 3 izquierda, 4 derecha (igual que en el juego)
export const DIRECCIONES = { 1: [0, 1], 2: [0, -1], 3: [-1, 0], 4: [1, 0] };
export const CUADROS_POR_CASILLA = { caminar: 16, correr: 8 };
export const NOMBRE_MAX = 16;
export const CHAT_MAX = 120;
// Los personajes salen de la ROM (datos/indice.json); el servidor solo acepta los de esa lista.
export const PERSONAJE_INICIAL = 'chico';
export const rivalEsBruno = (id) => id === 'chica' || id === 'des';
export const esIdPersonaje = (s) => typeof s === 'string' && /^[a-z0-9]{1,12}$/.test(s);

// Tipos de Pokémon en el orden de la ROM (el 9 es el tipo ??? que no se usa)
export const TIPOS = ['Normal', 'Lucha', 'Volador', 'Veneno', 'Tierra', 'Roca', 'Bicho', 'Fantasma', 'Acero', '???',
  'Fuego', 'Agua', 'Planta', 'Eléctrico', 'Psíquico', 'Hielo', 'Dragón', 'Siniestro', 'Hada'];

// El suelo que te mueve solo (`empujes` del mapa: { tipo: [[casilla, cuántas seguidas]...] }, lo pone herramientas/acertijos.mjs):
// h hielo (sigues hacia donde ibas), v<dir> flechas y corrientes, g<dir> los que te dejan girando y a donde paran
const EMPUJES = { h: ['hielo', 0], a: ['alto', 0], ...Object.fromEntries([1, 2, 3, 4].flatMap((d) => [[`v${d}`, ['va', d]], [`g${d}`, ['gira', d]]])) };
const SIN_SALIDA = new Set(['35.117', '39.34', '39.35']);
const deTramos = (l) => new Set((Array.isArray(l) ? l : []).flatMap(([i, n]) => Array.from({ length: n }, (_, k) => i + k)));
export function prepararMapa(m) {
  m.conPuentes = m.celdas?.includes(15) ?? false;
  m.puertasSet = new Set((m.puertas || []).map(([x, y]) => y * m.ancho + x));
  m.hierbaSet = new Set(Array.isArray(m.hierba) ? m.hierba.filter(Number.isInteger) : []);
  m.salvajesSet = new Set(m.hierbaSet); // donde salen al caminar: la hierba alta y, en `salvajes`, el suelo de las cuevas...
  for (const [i, n] of Array.isArray(m.salvajes) ? m.salvajes : []) for (let k = 0; k < n; k++) m.salvajesSet.add(i + k);
  m.hondasSet = deTramos(m.hondas); // el agua honda, donde se BUCEA, y en el fondo, donde hay techo y no se sube
  m.tapadasSet = deTramos(m.tapadas);
  m.cascadasSet = new Set(Array.isArray(m.cascadas) ? m.cascadas.filter(Number.isInteger) : []);
  m.secosSet = new Set(Array.isArray(m.secos) ? m.secos.filter(Number.isInteger) : []); // elevación 1 que no es agua
  m.saltosMap = new Map(); // casilla -> hacia dónde se salta ese bordillo
  if (m.saltos && typeof m.saltos === 'object') {
    for (const [dir, lista] of Object.entries(m.saltos)) {
      if (DIRECCIONES[dir] && Array.isArray(lista)) for (const k of lista) if (Number.isInteger(k)) m.saltosMap.set(k, Number(dir));
    }
  }
  m.biciMap = new Map(); // casilla -> hacia qué lados no se entra sin BICI (0 = ninguno: por todos la pide)
  if (m.bici && typeof m.bici === 'object') {
    for (const [dir, lista] of Object.entries(m.bici)) {
      if ((dir === '0' || DIRECCIONES[dir]) && Array.isArray(lista)) for (const k of lista) if (Number.isInteger(k)) m.biciMap.set(k, [...(m.biciMap.get(k) ?? []), Number(dir)]);
    }
  }
  m.empujeMap = new Map(); // casilla -> [tipo, dirección]: el suelo que te mueve solo (ver empujeEn)
  if (m.empujes && typeof m.empujes === 'object') {
    for (const [tipo, lista] of Object.entries(m.empujes)) {
      const e = EMPUJES[tipo];
      if (e && Array.isArray(lista)) for (const [i, n] of lista) for (let k = 0; k < n; k++) m.empujeMap.set(i + k, e);
    }
  }
  m.mostradoresSet = new Set(Array.isArray(m.mostradores) ? m.mostradores.filter(Number.isInteger) : []);
  if (!Array.isArray(m.npcs)) m.npcs = [];
  if (!Array.isArray(m.carteles)) m.carteles = [];
  if (!Array.isArray(m.conexiones)) m.conexiones = [];
  // la única salida la abría un guion de la ROM (los que atienden en la COLINA DESAFÍO): sin esto no se podía salir
  if (SIN_SALIDA.has(m.id) && m.warps?.[0] && !m.warps[0].tipo) Object.assign(m.warps[0], { tipo: 'flecha', dir: 1 });
  return m;
}

// Mapas conectados por los bordes (rutas): la casilla (x, y) fuera de m, ¿en qué mapa y casilla cae?
// conexiones: [{ dir (1 sur, 2 norte, 3 oeste, 4 este), offset, a (id del otro mapa), ancho, alto (del otro mapa) }].
// Igual que fieldmap.c. null si no hay nada.
export function cruce(m, x, y) {
  if (!Number.isInteger(x) || !Number.isInteger(y)) return null;
  for (const c of m.conexiones) {
    if (!Number.isInteger(c.ancho) || !Number.isInteger(c.alto) || !Number.isInteger(c.offset)) continue;
    let nx, ny;
    if (c.dir === 1 && y === m.alto) { nx = x - c.offset; ny = 0; }
    else if (c.dir === 2 && y === -1) { nx = x - c.offset; ny = c.alto - 1; }
    else if (c.dir === 3 && x === -1) { nx = c.ancho - 1; ny = y - c.offset; }
    else if (c.dir === 4 && x === m.ancho) { nx = 0; ny = y - c.offset; }
    else continue;
    if (nx >= 0 && ny >= 0 && nx < c.ancho && ny < c.alto) return { a: c.a, x: nx, y: ny };
  }
  return null;
}

// La casilla con la que se habla mirando hacia `dir` desde (x, y): la de enfrente, o la de detrás del mostrador
export function casillaDeEnfrente(m, x, y, dir) {
  const [dx, dy] = DIRECCIONES[dir] || [0, 0];
  let tx = x + dx, ty = y + dy;
  if (celda(m, tx, ty) !== null && m.mostradoresSet?.has(ty * m.ancho + tx)) { tx += dx; ty += dy; }
  return [tx, ty];
}

export const OPUESTA = { 1: 2, 2: 1, 3: 4, 4: 3 };

// Hierba alta: al caminar por ella pueden salir Pokémon salvajes
export const esHierba = (m, x, y) => Number.isInteger(x) && Number.isInteger(y) && x >= 0 && x < m.ancho
  && m.hierbaSet.has(y * m.ancho + x);

// Dónde pueden salir y con qué tabla: { tabla, como: 'tierra' | 'agua' }, o null. surf: va sobre el agua
export function salvajesEn(m, x, y, surf = false) {
  const k = y * m.ancho + x;
  if (surf) return m.encuentrosAgua && !m.cascadasSet.has(k) ? { tabla: m.encuentrosAgua, como: 'agua' } : null;
  return m.encuentros && x >= 0 && x < m.ancho && m.salvajesSet.has(k) ? { tabla: m.encuentros, como: 'tierra' } : null;
}

// Pokémon salvajes. Cada mapa con hierba trae su tabla de la ROM: { tasa, ranuras: [[min, max, especie] x 12] }.
// Como en el juego, las 12 ranuras salen con estas probabilidades (en %) y por paso sale uno con tasa*16 de 2880.
export const PESOS_RANURA = [20, 20, 10, 10, 10, 10, 5, 5, 4, 4, 1, 1];
export const PESOS_AGUA = [60, 30, 5, 4, 1]; // con SURF y al romper rocas son 5
export const pesosDe = (tabla) => (Array.isArray(tabla?.pesos) ? [tabla.pesos] : [PESOS_RANURA, PESOS_AGUA]).find((p) => p.length === tabla?.ranuras?.length) ?? null;
export const probEncuentro = (tasa) => (tasa * 16) / 2880;
// El nivel: el de la ranura; pero fuera de la historia, el que saldría por debajo de tu primer Pokémon (nivelGuia)
// sale a su nivel ±2, para que la pelea tenga chiste.
export const nivelSalvaje = (n, nivelGuia, azar5) => (nivelGuia > n ? Math.max(1, Math.min(100, nivelGuia - 2 + azar5)) : n);

// La ROM deja a muchos salvajes en un solo nivel (todos los de la ruta 101 al 2 o al 3): aquí cada ranura varía al menos
// 5 niveles alrededor del suyo (2 -> 1 a 5; 20 -> 18 a 22). Las que ya variaban más se quedan igual.
export const NIVELES_SALVAJE = 5;
export function rangoNivel(min, max) {
  const falta = NIVELES_SALVAJE - (max - min + 1);
  if (falta <= 0) return [min, max];
  const lo = Math.max(1, Math.min(min - Math.floor(falta / 2), 100 - NIVELES_SALVAJE + 1));
  return [lo, lo + NIVELES_SALVAJE - 1];
}

// Lo que sale en una tabla, por especie y de la más común a la más rara: [{ especie, prob (%), min, max }]
// (min y max: los niveles que pueden salir con ese nivelGuia; 0 = los de la tabla). [] si la tabla no sirve.
export function resumenSalvajes(tabla, nivelGuia = 0) {
  const pesos = Array.isArray(tabla?.ranuras) ? pesosDe(tabla) : null;
  if (!pesos) return [];
  const porEspecie = new Map();
  for (const [i, r] of tabla.ranuras.entries()) {
    const [desde, hasta, especie] = Array.isArray(r) ? r : [];
    if (![desde, hasta, especie].every(Number.isInteger) || especie <= 0 || desde < 1 || hasta < desde || hasta > 100) return [];
    const [min, max] = rangoNivel(desde, hasta);
    // los que quedan por debajo de la guía salen a guía-2..guía+2; los demás, a su nivel
    const lo = nivelGuia > min ? Math.max(1, nivelGuia - 2) : min;
    const hi = nivelGuia > min ? Math.min(100, Math.max(max, nivelGuia + 2)) : max;
    const e = porEspecie.get(especie);
    if (e) { e.prob += pesos[i]; e.min = Math.min(e.min, lo); e.max = Math.max(e.max, hi); } else porEspecie.set(especie, { especie, prob: pesos[i], min: lo, max: hi });
  }
  return [...porEspecie.values()].sort((a, b) => b.prob - a.prob || a.especie - b.especie);
}

// Dónde sale una especie (o cualquiera de sus formas) según datos/habitat.json (herramientas/habitat.mjs):
// [{ nombre, region, prob, min, max }] en el orden del archivo (región, nivel). [] si no sale en ningún lado.
export function lugaresDe(habitat, especies) {
  const lugares = Array.isArray(habitat?.lugares) ? habitat.lugares : [];
  const juntos = new Map();
  for (const sp of especies) {
    const lista = habitat?.especies?.[sp];
    if (!Array.isArray(lista)) continue;
    for (const e of lista) {
      const [l, prob, min, max] = Array.isArray(e) ? e : [];
      if (![l, prob, min, max].every(Number.isInteger) || !Array.isArray(lugares[l])) continue;
      const antes = juntos.get(l);
      if (antes) { antes.prob = Math.max(antes.prob, prob); antes.min = Math.min(antes.min, min); antes.max = Math.max(antes.max, max); }
      else juntos.set(l, { nombre: String(lugares[l][0]).slice(0, 40), region: String(lugares[l][1] ?? ''), prob, min, max });
    }
  }
  return [...juntos.values()];
}

// Valor de la casilla: (colisión << 4) | elevación. null si está fuera del mapa.
export function celda(m, x, y) {
  if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= m.ancho || y >= m.alto) return null;
  return m.celdas[y * m.ancho + x];
}

export const esPuerta = (m, x, y) => m.puertasSet.has(y * m.ancho + x);

// Igual que el juego: no se pisa si hay colisión, o si las elevaciones no coinciden
// (por ejemplo, el agua está en otra elevación que el suelo). 0 y 15 son comodines.
export function puedePisar(m, x, y, elevacion) {
  const c = celda(m, x, y);
  if (c === null || c >> 4 || esPuerta(m, x, y)) return false;
  const e = c & 15;
  return elevacion === 0 || e === 0 || e === 15 || e === elevacion;
}

// Puertas y salidas (warps). Número del warp en (x, y) para quien está a esa elevación y que cumpla `filtro`,
// o -1. Como GetWarpEventAtPosition del juego: un warp de elevación 0 sirve a cualquier altura. Y quien está en una casilla de
// elevación 0 usa el que haya: el juego compara con la altura que traías antes de llegar a ella (previousElevation).
export function warpEn(m, x, y, elevacion, filtro = () => true) {
  const lista = Array.isArray(m.warps) ? m.warps : [];
  for (let i = 0; i < lista.length; i++) {
    const w = lista[i];
    if (w && w.x === x && w.y === y && (w.e === 0 || elevacion === 0 || w.e === elevacion) && filtro(w)) return i;
  }
  return -1;
}

// La salida que se usa empujando hacia `dir` desde (x, y), como TryArrowWarp y TryDoorWarp del juego: una flecha (alfombra de
// salida, escalera de lado) donde estás, o una puerta delante si empujas hacia arriba. { tipo, i } o null. Da igual si surfeas:
// la GRUTA SOLAR y la GUARIDA AQUA tienen la salida sobre el agua.
export function salidaHacia(m, x, y, elev, dir) {
  const flecha = warpEn(m, x, y, elev, (w) => w.tipo === 'flecha' && w.dir === dir);
  if (flecha >= 0) return { tipo: 'flecha', i: flecha };
  const puerta = dir === 2 ? warpEn(m, x, y - 1, elev, (w) => w.tipo === 'puerta') : -1;
  return puerta >= 0 ? { tipo: 'puerta', i: puerta } : null;
}

// ---------------------------------------------------------------- SURF, CASCADA y bordillos (como en el juego)
// El agua donde se surfea es la de elevación 1 sin colisión. Las cascadas (MB_WATERFALL) se bajan solas y se
// suben con CASCADA. Los bordillos (MB_JUMP_*) se saltan solo hacia un lado: caes dos casillas más allá. Lo que
// hacen las MO de los obstáculos (CORTE, GOLPE ROCA, FUERZA) está en servidor/mo.mjs, y VUELO en servidor/vuelo.mjs.
export const MOS = ['corte', 'golpe', 'fuerza', 'surf', 'cascada', 'vuelo', 'buceo'];
export const esAgua = (m, x, y) => celda(m, x, y) === 1 && !esPuerta(m, x, y) && !m.secosSet?.has(y * m.ancho + x);
export const esCascada = (m, x, y) => celda(m, x, y) !== null && Boolean(m.cascadasSet?.has(y * m.ancho + x));
// ¿En (x, y) hay un bordillo que se salta hacia `dir`?
export const esSalto = (m, x, y, dir) => celda(m, x, y) !== null && m.saltosMap?.get(y * m.ancho + x) === dir;

// BUCEO: a dónde se baja desde el agua honda de (x, y), o a dónde se sale desde el fondo: { a, x, y }. null si ahí no se
// puede (los datos los pone herramientas/buceo.mjs)
export function bucearEn(m, x, y) {
  const k = y * m.ancho + x;
  if (celda(m, x, y) === null) return null;
  if (!m.sumergido) return m.bucea && m.hondasSet?.has(k) ? { a: m.bucea.a, x: m.bucea.x ?? x, y: m.bucea.y ?? y } : null;
  if (!m.sube || m.tapadasSet?.has(k)) return null;
  const e = m.sube.en?.find((o) => o.x === x && o.y === y);
  return e ? { a: e.a, x: e.ax, y: e.ay } : { a: m.sube.a, x: m.sube.x ?? x, y: m.sube.y ?? y };
}
// ¿Cabes ahí al bajar (en el fondo se camina) o al subir (se sale nadando)?
export const cabeBuceando = (m, x, y) => (m?.sumergido ? puedePisar(m, x, y, 0) : esAgua(m, x, y) && !esCascada(m, x, y));

// ¿Se puede andar en BICI en ese mapa? Donde se puede correr: afuera y en las cuevas, no dentro de los edificios
export const conBici = (m) => Boolean(m) && m.correr !== false && !m.sumergido;
// ¿Quedas montado al llegar a (x, y)? Donde solo se pasa en BICI te subes solo (si la llevas: `tiene`); en el agua y dentro
// de los edificios, a pie.
export const biciTras = (m, x, y, montado, surf, tiene) => conBici(m) && !surf && tiene === true && (montado || m.biciMap?.has(y * m.ancho + x) === true);

// ¿Para entrar a (x, y) yendo hacia `dir` hace falta la BICI? Los raíles y los escalones de tierra, por cualquier lado; las
// cuestas de barro, solo al subirlas; las casetas de los CARRILES DE BICIS, solo al entrar (`bici` del mapa, lo pone
// herramientas/detalles.mjs). Como en el juego, basta con llevarla.
export const pideBici = (m, x, y, dir) => {
  const lados = celda(m, x, y) === null ? null : m.biciMap?.get(y * m.ancho + x);
  return Boolean(lados && (lados.includes(0) || lados.includes(dir)));
};

// Un paso desde (x0, y0) hacia `dir` (la casilla de al lado es (x, y)) para quien está a elevación `elev` y surfea o
// no (`surf`), con lo que puede usar (`puede`: { surf, cascada, bici }). Devuelve dónde y cómo queda
// ({ x, y, elev, surf, salto }) o null si por ahí no se pasa. Si no surfeas y puedes, entrar al agua es empezar a
// surfear; surfeando, solo se baja a tierra de elevación 3 (CanStopSurfing). Sin SURF el agua es pared aunque estés
// en una casilla comodín (0 o 15). En un bordillo hacia `dir` se salta: se cae en la casilla de después (salto: true).
export function pasoPosible(m, x0, y0, x, y, dir, { elev, surf }, puede = {}) {
  if (!puede.bici && pideBici(m, x, y, dir)) return null;
  if (!surf && esSalto(m, x, y, dir)) {
    const [dx, dy] = DIRECCIONES[dir];
    const lx = x + dx, ly = y + dy;
    // como en el juego, no importa a qué altura caes: de un borde alto se baja a la playa (CIUDAD CALAGUA)
    if (celda(m, lx, ly) === null || esAgua(m, lx, ly) || esCascada(m, lx, ly) || !puedePisar(m, lx, ly, 0)) return null;
    return { x: lx, y: ly, elev: elevacionTras(m, x0, y0, lx, ly, elev), surf: false, salto: true };
  }
  const c = celda(m, x, y);
  if (c === null || c >> 4 || esPuerta(m, x, y)) return null;
  const e = c & 15;
  if (surf) {
    if (esCascada(m, x, y)) return dir === 1 || (dir === 2 && puede.cascada) ? { x, y, elev: 1, surf: true } : null;
    // como el motor del juego: surfeando no se mira qué casilla es, solo su elevación (la base de una cascada se cruza)
    if (e === 1 || e === 0 || e === 15) return { x, y, elev: 1, surf: true };
    return e === 3 ? { x, y, elev: 3, surf: false } : null;
  }
  if (esCascada(m, x, y)) return null;
  // al agua solo se entra desde la orilla (elevación 3), como en el juego: desde un borde alto ya no habría cómo volver
  if (esAgua(m, x, y)) return puede.surf && (elev === 3 || elev === 0 || elev === 15) ? { x, y, elev: 1, surf: true } : null;
  if (!puedePisar(m, x, y, elev)) return null;
  return { x, y, elev: elevacionTras(m, x0, y0, x, y, elev), surf: false };
}

// Hacia dónde te lleva el suelo de (x, y) si llegaste yendo hacia `dir` (giro: hacia dónde vas girando, 0 si no):
// { dir, giro } o null. Como los "forced movement" del juego: el que gira no para hasta chocar o llegar a un alto.
export function empujeEn(m, x, y, dir, giro = 0) {
  const [tipo, d] = m.empujeMap?.get(y * m.ancho + x) ?? [];
  if (tipo === 'alto') return null;
  if (tipo === 'hielo') return { dir, giro: 0 };
  if (tipo === 'va') return { dir: d, giro: 0 };
  if (tipo === 'gira') return { dir: d, giro: d };
  return giro ? { dir: giro, giro } : null;
}

// El paso que el suelo le hace dar a quien está en q ({ x, y, dir, elev, surf, giro }), o null si puede ir a donde quiera
// (también si algo le estorba: entonces se para ahí). ocupada(x, y): si hay alguien. fuera(x, y, dir): si por ese borde
// se pasa al mapa de al lado.
export function empujon(m, q, puede = {}, ocupada = () => false, fuera = () => false) {
  const e = empujeEn(m, q.x, q.y, q.dir, q.giro);
  if (!e) return null;
  const x = q.x + DIRECCIONES[e.dir][0], y = q.y + DIRECCIONES[e.dir][1];
  if (celda(m, x, y) === null) return fuera(x, y, e.dir) ? e : null;
  const r = pasoPosible(m, q.x, q.y, x, y, e.dir, { elev: q.elev, surf: q.surf }, puede);
  return r && !ocupada(r.x, r.y) && !chocaGiro(m, x, y, e.dir) ? e : null;
}

// En los cruces (15) manda la altura por la que se entró: 4 es el tablero,
// 1 es SURF y 3 es el camino inferior. El seguidor puede ir una casilla detrás.
export function sobrePuente(m, p) {
  if (!m.conPuentes || p.surf || p.agua) return false;
  const piso = celda(m, Math.round(p.px / 16), Math.round(p.py / 16));
  if (piso !== 15) return piso === 4;
  const altura = p.elev ?? p.dueno?.elev;
  return altura === 4 || altura === 15;
}

export function elevacionTras(m, x0, y0, x, y, elevacion) {
  const e = celda(m, x, y) & 15, antes = celda(m, x0, y0) & 15;
  if (e === 15 || antes === 15) return elevacion;
  return e;
}

// ---------------------------------------------------------------- las puertas giratorias (gimnasio de ARBORADA, CASA TRETA)
// `giros` del mapa: { puertas: [[x, y, forma, orientación]...], formas: [[8 banderas]...] }. Cada puerta es un poste en la
// esquina de cuatro casillas con hasta cuatro brazos (norte, este, sur, oeste) de una o dos casillas; al empujar un
// brazo gira un cuarto de vuelta si nada le estorba (rotating_gate.c). `girosDe(m)` es cómo están ahora: una orientación
// (0 a 3) por puerta; cada jugador tiene las suyas.
const CW = [[0, -1], [1, -2], [0, 0], [1, 0], [-1, 0], [-1, 1], [-1, -1], [-2, -1]];
const CCW = [[-1, -1], [-1, -2], [0, -1], [1, -1], [0, 0], [0, 1], [-1, 0], [-2, 0]];
// qué brazo se empuja al entrar a cada casilla de las 4x4 alrededor del poste, y hacia dónde gira: [brazo, largo, 1 | -1]
function brazoEmpujado(dir, cx, cy) {
  if (dir === 2 && cy === 1) return [[3, 1, 1], [3, 0, 1], [1, 0, -1], [1, 1, -1]][cx];
  if (dir === 1 && cy === 2) return [[3, 1, -1], [3, 0, -1], [1, 0, 1], [1, 1, 1]][cx];
  if (dir === 3 && cx === 1) return [[0, 1, -1], [0, 0, -1], [2, 0, 1], [2, 1, 1]][cy];
  if (dir === 4 && cx === 2) return [[0, 1, 1], [0, 0, 1], [2, 0, -1], [2, 1, -1]][cy];
  return null;
}
export const girosDe = (m) => (m.giros ? m.giros.ahora ?? m.giros.puertas.map((p) => p[3]) : []);
// Entrar a (x, y) hacia `dir`: null si no toca ninguna puerta, { choca: true } si la toca y no puede girar, o
// { i, orientacion } con la que gira
export function giroAlEntrar(m, x, y, dir) {
  if (!m.giros) return null;
  const ahora = girosDe(m);
  for (const [i, [gx, gy, forma]] of m.giros.puertas.entries()) {
    const cx = x - gx + 2, cy = y - gy + 2;
    if (cx < 0 || cy < 0 || cx > 3 || cy > 3) continue;
    const b = brazoEmpujado(dir, cx, cy);
    if (!b) continue;
    const brazos = m.giros.formas[forma];
    if (!brazos[((b[0] - ahora[i] + 4) % 4) * 2 + b[1]]) continue;
    const barre = b[2] > 0 ? CW : CCW;
    for (let k = 0; k < 8; k++) {
      if (!brazos[k]) continue;
      const [dx, dy] = barre[2 * ((ahora[i] + (k >> 1)) % 4) + (k & 1)], c = celda(m, gx + dx, gy + dy);
      if (c === null || c >> 4) return { choca: true };
    }
    return { i, orientacion: (ahora[i] + b[2] + 4) % 4 };
  }
  return null;
}
export const chocaGiro = (m, x, y, dir) => Boolean(giroAlEntrar(m, x, y, dir)?.choca);

// ---------------------------------------------------------------- los acertijos (servidor/acertijos.mjs)
// El mapa como lo ve un jugador: el de todos (base, ya preparado) con sus casillas cambiadas y sus puertas giratorias. Un
// parche es [casilla, pieza (el dibujo), celda, uso?, empuje?] (herramientas/acertijos.mjs). El de todos no se toca.
export function conParches(base, parches = [], giros = null) {
  const m = Object.create(base);
  if (base.giros) m.giros = { ...base.giros, ahora: base.giros.puertas.map((p, i) => (Number.isInteger(giros?.[i]) ? giros[i] & 3 : p[3])) };
  if (!parches.length) return m;
  m.celdas = base.celdas.slice();
  m.empujeMap = new Map(base.empujeMap);
  m.puertasSet = new Set(base.puertasSet);
  m.warps = base.warps?.slice() ?? [];
  if (parches.some((p) => p[5])) m.saltosMap = new Map(base.saltosMap);
  for (const [k, , c, uso, empuje, salto] of parches) {
    if (!Number.isInteger(k) || k < 0 || k >= m.celdas.length || !Number.isInteger(c)) continue;
    m.celdas[k] = c;
    if (Object.hasOwn(EMPUJES, empuje ?? '')) m.empujeMap.set(k, EMPUJES[empuje]); else m.empujeMap.delete(k);
    if (salto) m.saltosMap.set(k, salto); // (un bordillo: solo en los pisos que se arman)
    if (uso === 'puerta') m.puertasSet.add(k); else m.puertasSet.delete(k);
    m.warps.forEach((w, i) => {
      if (!w || w.y * m.ancho + w.x !== k) return;
      const { tipo, dir, ...r } = w;
      m.warps[i] = uso === 'puerta' || uso === 'pisar' ? { ...r, tipo: uso } : DIRECCIONES[uso] ? { ...r, tipo: 'flecha', dir: uso } : r;
    });
  }
  return m;
}

// Los pisos que se arman al momento (la PIRÁMIDE BATALLA, la COLINA DESAFÍO): qué cuadro de `acertijo.cuadros` va en cada
// lugar. cuadros: [[cuál, x, y]...]. Devuelve los parches (herramientas/piramide.mjs)
export function deCuadros(base, cuadros) {
  const a = base?.acertijo?.cuadros, r = [];
  if (!a || !Array.isArray(cuadros)) return r;
  for (const q of cuadros.slice(0, 64)) {
    const [cual, x, y] = Array.isArray(q) ? q : [], c = a.lista[cual];
    if (!Array.isArray(c) || ![x, y].every((v) => Number.isInteger(v) && v >= 0)) continue;
    for (let i = 0; 2 * i < c.length; i++) {
      const px = x + i % a.ancho, py = y + Math.floor(i / a.ancho);
      if (px < base.ancho && py < base.alto) r.push([py * base.ancho + px, c[2 * i], c[2 * i + 1], 0, a.empujes?.[c[2 * i]], a.saltos?.[c[2 * i]]]);
    }
  }
  return r;
}

// Rangos de puntos de código que se quitan: controles, dirección de texto (bidi) e invisibles.
// Están escritos en números para que ningún editor los altere.
const RAROS = [
  [0x00, 0x1F], [0x7F, 0x9F], [0xAD, 0xAD], [0x200B, 0x200F], [0x2028, 0x202E],
  [0x2060, 0x2069], [0xFEFF, 0xFEFF], [0xFFF9, 0xFFFB],
];
const ESPACIOS = [0x09, 0x0A, 0x0D]; // tabulador y saltos de línea: se vuelven espacios
const esRaro = (cp) => RAROS.some(([a, b]) => cp >= a && cp <= b);

export function limpiarTexto(s, max) {
  if (typeof s !== 'string') return '';
  const limpio = [...s.normalize('NFC')]
    .map((c) => (ESPACIOS.includes(c.codePointAt(0)) ? ' ' : c))
    .filter((c) => !esRaro(c.codePointAt(0)))
    .join('')
    .replace(/ +/g, ' ')
    .trim();
  return [...limpio].slice(0, max).join('').trim();
}

// El mote de un POKéMON: hasta 12, con letras, números y algún signo ('' si no sirve)
export const MOTE_MAX = 12;
export function limpiarMote(s) {
  const t = limpiarTexto(s, MOTE_MAX);
  return /^[\p{L}\p{N}¡¿♂♀][\p{L}\p{N} _.\-'!?¡¿♂♀]*$/u.test(t) ? t : '';
}

// Nombres: letras (con tildes), números, espacio, guion, guion bajo y punto.
export function limpiarNombre(s) {
  const t = limpiarTexto(s, NOMBRE_MAX);
  return /^[\p{L}\p{N}][\p{L}\p{N} _.\-]*$/u.test(t) ? t : '';
}
