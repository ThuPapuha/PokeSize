// Texto con las fuentes del juego (sacadas de la ROM a datos/combate/interfaz/fuentes.png).
// En la imagen cada letra ocupa una celda de 16x16 (32 por fila): la fuente normal arriba, la
// pequeña en medio y la estrecha abajo. El rojo es el color de la letra y el verde su sombra; aquí se pintan con los
// colores que se pidan (como hace el juego con la paleta de cada ventana).
const CELDA = 16;
const POR_FILA = 32;
const BASE = { normal: 0, pequena: 256, estrecha: 512 };

export class Fuente {
  constructor() {
    this.listo = false;
    this.anchos = { normal: [], pequena: [], estrecha: [] };
    this.letras = new Map();
    this.colores = {};
    this.tintadas = new Map();
  }

  async cargar(ruta = '/datos/combate/interfaz') {
    const [info, img] = await Promise.all([
      fetch(`${ruta}/interfaz.json`).then((r) => { if (!r.ok) throw new Error('faltan los datos de la interfaz'); return r.json(); }),
      cargarImagen(`${ruta}/fuentes.png`),
    ]);
    for (const k of Object.keys(BASE)) {
      const lista = Array.isArray(info.anchos?.[k]) && img.height >= BASE[k] + 256 ? info.anchos[k] : []; // (los datos de antes no traen la estrecha)
      this.anchos[k] = lista.map((w) => (Number.isInteger(w) && w >= 0 && w <= 16 ? w : 6));
    }
    for (const [c, v] of Object.entries(info.letras || {})) if (typeof c === 'string' && Number.isInteger(v) && v >= 0 && v < 512) this.letras.set(c, v);
    this.colores = info.colores || {};
    this.info = info;
    this.img = img;
    this.listo = true;
    return info;
  }

  // Código del juego para una letra (lo que no existe se cambia por algo parecido)
  codigo(c) {
    if (this.letras.has(c)) return this.letras.get(c);
    const cp = c.codePointAt(0);
    if (cp >= 0xE000 && cp < 0xE200) return cp - 0xE000; // letras especiales del juego por su número
    const sin = c.normalize('NFD').replace(/[̀-ͯ]/g, '');
    if (sin !== c && this.letras.has(sin)) return this.letras.get(sin);
    if (c === '\'' && this.letras.has('’')) return this.letras.get('’');
    if (c === '"' && this.letras.has('”')) return this.letras.get('”');
    const parecida = { '−': '-', '—': '-', '•': '·', '[': '(', ']': ')' }[c]; // la ROM no trae corchetes
    if (parecida && this.letras.has(parecida)) return this.letras.get(parecida);
    return this.letras.get('?') ?? 0;
  }

  anchoLetra(cod, fuente) {
    return this.anchos[fuente][cod] ?? 6;
  }

  ancho(texto, fuente = 'normal') {
    let w = 0;
    for (const c of String(texto)) w += this.anchoLetra(this.codigo(c), fuente);
    return w;
  }

  // Para que un nombre quepa en `ancho` píxeles: la primera de esas fuentes en la que entra, como hace el juego; si no
  // entra en ninguna, la última con el texto recortado
  ajustar(texto, ancho, fuentes = ['pequena', 'estrecha']) {
    const hay = fuentes.filter((f, k) => !k || this.anchos[f]?.length);
    const fuente = hay.find((f) => this.ancho(texto, f) <= ancho) ?? hay.at(-1);
    let t = String(texto);
    while (t.length && this.ancho(t, fuente) > ancho) t = t.slice(0, -1);
    return { texto: t, fuente };
  }

  // Copia de la hoja de letras pintada con [color, sombra] (RGB). Como todo lienzo que se pinta una vez y se guarda, va
  // en memoria normal (willReadFrequently): los de la tarjeta gráfica quedan en blanco si el celular la libera estando
  // en otra app, y al volver el juego se quedaba sin letras.
  tintada(colores) {
    const clave = JSON.stringify(colores);
    let lienzo = this.tintadas.get(clave);
    if (lienzo) return lienzo;
    lienzo = document.createElement('canvas');
    lienzo.width = this.img.width;
    lienzo.height = this.img.height;
    const g = lienzo.getContext('2d', { willReadFrequently: true });
    g.drawImage(this.img, 0, 0);
    const datos = g.getImageData(0, 0, lienzo.width, lienzo.height);
    const d = datos.data;
    const [fg, sombra] = colores;
    for (let i = 0; i < d.length; i += 4) {
      if (!d[i + 3]) continue;
      const c = d[i] > 128 && d[i + 1] < 128 ? fg : d[i + 1] > 128 && d[i] < 128 ? sombra : null;
      if (!c) { d[i + 3] = 0; continue; }
      d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255;
    }
    g.putImageData(datos, 0, 0);
    this.tintadas.set(clave, lienzo);
    return lienzo;
  }

  // Escribe texto en (x, y). Devuelve la x final. limite = cuántas letras dibujar (para ir escribiendo).
  escribir(g, texto, x, y, { fuente = 'normal', colores = [[255, 255, 255], [107, 90, 115]], limite = Infinity, alinear = 'izquierda' } = {}) {
    if (!this.listo) return x;
    const t = String(texto);
    if (alinear === 'derecha') x -= this.ancho(t, fuente);
    else if (alinear === 'centro') x -= Math.floor(this.ancho(t, fuente) / 2);
    const hoja = this.tintada(colores);
    const base = BASE[fuente];
    let n = 0;
    for (const c of t) {
      if (n++ >= limite) break;
      const cod = this.codigo(c);
      const w = this.anchoLetra(cod, fuente);
      if (c !== ' ') g.drawImage(hoja, (cod % POR_FILA) * CELDA, base + Math.floor(cod / POR_FILA) * CELDA, CELDA, CELDA, x, y, CELDA, CELDA);
      x += w;
    }
    return x;
  }

  // Parte un texto en líneas que quepan en "ancho" píxeles
  partir(texto, ancho, fuente = 'normal') {
    const lineas = [];
    for (const parrafo of String(texto).split('\n')) {
      let linea = '';
      for (const palabra of parrafo.split(' ')) {
        const prueba = linea ? `${linea} ${palabra}` : palabra;
        if (linea && this.ancho(prueba, fuente) > ancho) { lineas.push(linea); linea = palabra; }
        else linea = prueba;
      }
      lineas.push(linea);
    }
    return lineas;
  }
}

export function cargarImagen(src) {
  return new Promise((ok, mal) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = () => mal(new Error(`no se pudo cargar ${src}`));
    i.src = src;
  });
}
