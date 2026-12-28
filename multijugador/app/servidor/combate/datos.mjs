// Datos de combate sacados de la ROM (datos/combate/*.json) y tablas fijas del juego
// (tabla de tipos, nombres en español, objetos y movimientos especiales).
import fs from 'node:fs';
import path from 'node:path';

// Los nombres de los tipos están en reglas.js porque también los usa el navegador
import { TIPOS } from '../../publico/reglas.js';
import { Aprendizaje } from '../../publico/movimientos.js';
export { TIPOS };
export const T = {
  NORMAL: 0, LUCHA: 1, VOLADOR: 2, VENENO: 3, TIERRA: 4, ROCA: 5, BICHO: 6, FANTASMA: 7, ACERO: 8, MISTERIO: 9,
  FUEGO: 10, AGUA: 11, PLANTA: 12, ELECTRICO: 13, PSIQUICO: 14, HIELO: 15, DRAGON: 16, SINIESTRO: 17, HADA: 18,
};
export const esTipo = (t) => Number.isInteger(t) && t >= 0 && t < TIPOS.length && t !== T.MISTERIO;

// Tabla de eficacia: [atacante][defensor]; lo que no aparece vale 1
const DEBIL = {
  0: { 5: 0.5, 7: 0, 8: 0.5 },
  1: { 0: 2, 2: 0.5, 3: 0.5, 5: 2, 6: 0.5, 7: 0, 8: 2, 14: 0.5, 15: 2, 17: 2, 18: 0.5 },
  2: { 1: 2, 5: 0.5, 6: 2, 8: 0.5, 12: 2, 13: 0.5 },
  3: { 3: 0.5, 4: 0.5, 5: 0.5, 7: 0.5, 8: 0, 12: 2, 18: 2 },
  4: { 2: 0, 3: 2, 5: 2, 6: 0.5, 8: 2, 10: 2, 12: 0.5, 13: 2 },
  5: { 1: 0.5, 2: 2, 4: 0.5, 6: 2, 8: 0.5, 10: 2, 15: 2 },
  6: { 1: 0.5, 2: 0.5, 3: 0.5, 7: 0.5, 8: 0.5, 10: 0.5, 12: 2, 14: 2, 17: 2, 18: 0.5 },
  7: { 0: 0, 7: 2, 14: 2, 17: 0.5 },
  8: { 5: 2, 8: 0.5, 10: 0.5, 11: 0.5, 13: 0.5, 15: 2, 18: 2 },
  10: { 5: 0.5, 6: 2, 8: 2, 10: 0.5, 11: 0.5, 12: 2, 15: 2, 16: 0.5 },
  11: { 4: 2, 5: 2, 10: 2, 11: 0.5, 12: 0.5, 16: 0.5 },
  12: { 2: 0.5, 3: 0.5, 4: 2, 5: 2, 6: 0.5, 8: 0.5, 10: 0.5, 11: 2, 12: 0.5, 16: 0.5 },
  13: { 2: 2, 4: 0, 11: 2, 12: 0.5, 13: 0.5, 16: 0.5 },
  14: { 1: 2, 3: 2, 8: 0.5, 14: 0.5, 17: 0 },
  15: { 2: 2, 4: 2, 8: 0.5, 10: 0.5, 11: 0.5, 12: 2, 15: 0.5, 16: 2 },
  16: { 8: 0.5, 16: 2, 18: 0 },
  17: { 1: 0.5, 7: 2, 14: 2, 17: 0.5, 18: 0.5 },
  18: { 1: 2, 3: 0.5, 8: 0.5, 10: 0.5, 16: 2, 17: 2 },
};
export const eficacia = (atk, def) => DEBIL[atk]?.[def] ?? 1;

export const STATS = ['ps', 'at', 'df', 'ae', 'de', 've'];
export const NOMBRE_STAT = {
  at: 'Ataque', df: 'Defensa', ae: 'Ataque Especial', de: 'Defensa Especial', ve: 'Velocidad', pr: 'Precisión', ev: 'Evasión',
};

// Banderas de movimientos (u32 en el byte 15 de cada movimiento)
export const BANDERA = {
  CONTACTO: 0x1, MAGIC_COAT: 0x4, CRITICO_ALTO: 0x40, PUNO: 0x100, FUERZA_BRUTA: 0x200, MORDISCO: 0x400,
  PULSO: 0x800, SONIDO: 0x1000, POLVO: 0x8000, DANZA: 0x10000, CORTE: 0x40000, EXCAVAR: 0x400000, BUCEO: 0x800000,
};
// Objetivos (u16 en el byte 8)
export const OBJETIVO = { ELEGIDO: 0, AMBOS: 0x08, USUARIO: 0x10, TODOS: 0x20 };

// Cristales Z de tipo (ids 357-374) y exclusivos (375-391), en el orden de la ROM
export const Z_TIPO = [0, 10, 11, 13, 12, 15, 1, 3, 4, 2, 14, 6, 5, 7, 16, 17, 8, 18]; // Normastal Z, Pirostal Z...
export const Z_PRIMERO = 357;
// Movimientos Z exclusivos: cristal (inglés) -> { especies (inglés), movimiento base (inglés), índice en los nombres Z, potencia }
export const Z_EXCLUSIVOS = {
  'Pikanium Z': { especies: ['Pikachu'], base: 'Volt Tackle', i: 18, p: 210 },
  'Pikashunium Z': { especies: ['Pikachu'], base: 'Thunderbolt', i: 19, p: 195 },
  'Aloraichium Z': { especies: ['Raichu'], base: 'Thunderbolt', i: 20, p: 175, efecto: 'par' },
  'Eevium Z': { especies: ['Eevee'], base: 'Last Resort', i: 21, p: 0, efecto: 'evoboost' },
  'Snorlium Z': { especies: ['Snorlax'], base: 'Giga Impact', i: 22, p: 210 },
  'Mewnium Z': { especies: ['Mew'], base: 'Psychic', i: 23, p: 185, efecto: 'campo_psiquico' },
  'Decidium Z': { especies: ['Decidueye'], base: 'Spirit Shackle', i: 24, p: 180 },
  'Incinium Z': { especies: ['Incineroar'], base: 'Darkest Lariat', i: 25, p: 180 },
  'Primarium Z': { especies: ['Primarina'], base: 'Sparkling Aria', i: 26, p: 195 },
  'Lycanium Z': { especies: ['Lycanroc'], base: 'Stone Edge', i: 27, p: 190, efecto: 'quitar_campo' },
  'Mimikium Z': { especies: ['Mimikyu'], base: 'Play Rough', i: 28, p: 190 },
  'Kommonium Z': { especies: ['Kommo-o'], base: 'Clanging Scales', i: 29, p: 185, efecto: 'todo_mas' },
  'Tapunium Z': { especies: ['Tapu Koko', 'Tapu Lele', 'Tapu Bulu', 'Tapu Fini'], base: 'Nature’s Madness', i: 30, p: 0, efecto: 'tres_cuartos' },
  'Solganium Z': { especies: ['Solgaleo', 'Necrozma'], base: 'Sunsteel Strike', i: 31, p: 200 },
  'Lunalium Z': { especies: ['Lunala', 'Necrozma'], base: 'Moongeist Beam', i: 32, p: 200 },
  'Ultranecrozium Z': { especies: ['Necrozma'], base: 'Photon Geyser', i: 33, p: 200 },
  'Marshadium Z': { especies: ['Marshadow'], base: 'Spectral Thief', i: 34, p: 195 },
};

// Potencia de los movimientos Z según la potencia base
export function potenciaZ(p) {
  if (p <= 55) return 100;
  if (p <= 65) return 120;
  if (p <= 75) return 140;
  if (p <= 85) return 160;
  if (p <= 95) return 175;
  if (p <= 100) return 180;
  if (p <= 110) return 185;
  if (p <= 125) return 190;
  if (p <= 130) return 195;
  return 200;
}
// Potencia de los Maximovimientos (Lucha y Veneno usan la tabla baja)
export function potenciaMax(p, tipo) {
  const baja = tipo === T.LUCHA || tipo === T.VENENO;
  const tabla = baja ? [70, 75, 80, 85, 90, 95, 100] : [90, 100, 110, 120, 130, 140, 150];
  if (p <= 1) return baja ? 75 : 100;
  if (p <= 40) return tabla[0];
  if (p <= 50) return tabla[1];
  if (p <= 60) return tabla[2];
  if (p <= 70) return tabla[3];
  if (p <= 100) return tabla[4];
  if (p <= 140) return tabla[5];
  return tabla[6];
}
// Índice del Maximovimiento de cada tipo en la lista de nombres Max (0 = Maxibarrera)
export const MAX_POR_TIPO = { 0: 1, 1: 2, 2: 3, 3: 4, 4: 5, 5: 6, 6: 7, 7: 8, 8: 9, 10: 10, 11: 11, 12: 12, 13: 13, 14: 14, 15: 15, 16: 16, 17: 17, 18: 18 };
// Movimientos Gigamax: especie base (inglés) -> [tipo, índice en la lista Max]
export const GIGAMAX = {
  Venusaur: [12, 19], Charizard: [10, 20], Blastoise: [11, 21], Butterfree: [6, 22], Pikachu: [13, 23], Meowth: [0, 24],
  Machamp: [1, 25], Gengar: [7, 26], Kingler: [11, 27], Lapras: [15, 28], Eevee: [0, 29], Snorlax: [0, 30],
  Garbodor: [3, 31], Melmetal: [8, 32], Rillaboom: [12, 33], Cinderace: [10, 34], Inteleon: [11, 35], Corviknight: [2, 36],
  Orbeetle: [14, 37], Drednaw: [11, 38], Coalossal: [5, 39], Flapple: [12, 40], Appletun: [12, 41], Sandaconda: [4, 42],
  Toxtricity: [13, 43], Centiskorch: [10, 44], Hatterene: [18, 45], Grimmsnarl: [17, 46], Alcremie: [18, 47],
  Copperajah: [8, 48], Duraludon: [16, 49], Urshifu: [17, 50],
};

// Objetos que potencian un tipo un 20 %
export const OBJETO_TIPO = {
  'Silk Scarf': 0, 'Black Belt': 1, 'Sharp Beak': 2, 'Poison Barb': 3, 'Soft Sand': 4, 'Hard Stone': 5, 'Silver Powder': 6,
  'Spell Tag': 7, 'Metal Coat': 8, Charcoal: 10, 'Mystic Water': 11, 'Miracle Seed': 12, Magnet: 13, 'Twisted Spoon': 14,
  'Never-Melt Ice': 15, 'Dragon Fang': 16, 'Black Glasses': 17, 'Fairy Feather': 18,
  'Fist Plate': 1, 'Sky Plate': 2, 'Toxic Plate': 3, 'Earth Plate': 4, 'Stone Plate': 5, 'Insect Plate': 6, 'Spooky Plate': 7,
  'Iron Plate': 8, 'Flame Plate': 10, 'Splash Plate': 11, 'Meadow Plate': 12, 'Zap Plate': 13, 'Mind Plate': 14,
  'Icicle Plate': 15, 'Draco Plate': 16, 'Dread Plate': 17, 'Pixie Plate': 18,
};
// Las gemas potencian una vez un movimiento de su tipo
export const GEMA = {
  'Normal Gem': 0, 'Fighting Gem': 1, 'Flying Gem': 2, 'Poison Gem': 3, 'Ground Gem': 4, 'Rock Gem': 5, 'Bug Gem': 6, 'Ghost Gem': 7,
  'Steel Gem': 8, 'Fire Gem': 10, 'Water Gem': 11, 'Grass Gem': 12, 'Electric Gem': 13, 'Psychic Gem': 14, 'Ice Gem': 15, 'Dragon Gem': 16,
  'Dark Gem': 17, 'Fairy Gem': 18,
};
// Bayas que reducen a la mitad un golpe muy eficaz de un tipo
export const BAYA_RESISTE = {
  'Occa Berry': 10, 'Passho Berry': 11, 'Wacan Berry': 13, 'Rindo Berry': 12, 'Yache Berry': 15, 'Chople Berry': 1,
  'Kebia Berry': 3, 'Shuca Berry': 4, 'Coba Berry': 2, 'Payapa Berry': 14, 'Tanga Berry': 6, 'Charti Berry': 5,
  'Kasib Berry': 7, 'Haban Berry': 16, 'Colbur Berry': 17, 'Babiri Berry': 8, 'Chilan Berry': 0, 'Roseli Berry': 18,
};
// Objetos con efecto en combate (por nombre en inglés). Además se aceptan megapiedras, cristales Z y prismas.
export const OBJETOS_COMBATE = new Set([
  ...Object.keys(OBJETO_TIPO), ...Object.keys(BAYA_RESISTE), ...Object.keys(GEMA),
  'Everstone', 'Destiny Knot', // (no hacen nada en la pelea: son para la crianza)
  'Macho Brace', 'Power Weight', 'Power Bracer', 'Power Belt', 'Power Lens', 'Power Band', 'Power Anklet',
  'Leftovers', 'Black Sludge', 'Life Orb', 'Choice Band', 'Choice Specs', 'Choice Scarf', 'Expert Belt', 'Muscle Band',
  'Wise Glasses', 'Focus Sash', 'Focus Band', 'Sitrus Berry', 'Oran Berry', 'Berry Juice', 'Lum Berry', 'Chesto Berry', 'Cheri Berry',
  'Pecha Berry', 'Rawst Berry', 'Aspear Berry', 'Persim Berry', 'Assault Vest', 'Eviolite', 'Rocky Helmet', 'Air Balloon',
  'Heavy-Duty Boots', 'Light Clay', 'Damp Rock', 'Heat Rock', 'Smooth Rock', 'Icy Rock', 'Terrain Extender', 'Scope Lens',
  'Razor Claw', 'Wide Lens', 'Zoom Lens', 'Bright Powder', 'King’s Rock', 'Razor Fang', 'Shell Bell', 'Quick Claw',
  'Light Ball', 'Thick Club', 'Toxic Orb', 'Flame Orb', 'Weakness Policy', 'White Herb', 'Power Herb', 'Clear Amulet',
  'Covert Cloak', 'Loaded Dice', 'Punching Glove', 'Safety Goggles', 'Protective Pads', 'Big Root', 'Throat Spray',
  'Blunder Policy', 'Kee Berry', 'Maranga Berry', 'Liechi Berry', 'Ganlon Berry', 'Salac Berry', 'Petaya Berry',
  'Apicot Berry', 'Booster Energy', 'Rusted Sword', 'Rusted Shield', 'Red Orb', 'Blue Orb', 'Metronome', 'Mental Herb',
  'Adamant Crystal', 'Lustrous Globe', 'Griseous Core', 'Adamant Orb', 'Lustrous Orb', 'Griseous Orb',
  // estos no hacen nada en combate: hay legendarios que solo salen si los llevan puestos (servidor/legendarios.mjs)
  'Stardust', 'Blue Flute', 'Red Flute', 'Heart Scale', 'Health Mochi', 'Muscle Mochi', 'Resist Mochi', 'Genius Mochi',
  'Clever Mochi', 'Swift Mochi', 'Fresh Start Mochi',
]);

export class DatosCombate {
  // `carpeta`: datos/combate. También acepta los objetos ya leídos (para pruebas).
  constructor(fuente) {
    const leer = (n) => (typeof fuente === 'string' ? JSON.parse(fs.readFileSync(path.join(fuente, `${n}.json`), 'utf8')) : fuente[n]);
    this.especies = leer('especies');
    this.aprendizaje = leer('aprendizaje');
    this.movs = leer('movimientos');
    this.habilidades = leer('habilidades');
    this.objetos = leer('objetos');
    this.zmax = leer('zmax');
    // precios, bolsillos y descripciones de la tabla de objetos de la ROM (los datos viejos no los traen)
    let info = null;
    try { info = leer('objetos-info'); } catch { /* sin el archivo: sin precios */ }
    this.infoObj = Array.isArray(info) ? info : [];
    this.movPorNombre = new Map(this.movs.map((m, i) => [m.en, i]));
    this.objPorNombre = new Map(this.objetos.map((o, i) => [o.en, i]));
    this.aprende = this.aprendizaje.map((l) => (l ? new Set(l) : null));
    // qué puede tener cada Pokémon según su nivel y tus MT (publico/movimientos.js)
    this.reglas = new Aprendizaje({ especies: this.especies, aprendizaje: this.aprendizaje, infoObj: this.infoObj });
    // objetos que se pueden equipar: los de la lista, megapiedras, cristales Z
    const otrosCambios = new Set();
    this.megapiedras = new Set();
    for (const e of this.especies) for (const [m, , p1] of e?.fc || []) {
      if (m === 11) this.megapiedras.add(p1);
      else if (m === 13 || m === 16 || m === 1 || m === 6) otrosCambios.add(p1);
    }
    this.equipables = [];
    this.objetos.forEach((o, i) => {
      if (!i || !o.en) return;
      if (OBJETOS_COMBATE.has(o.en) || this.megapiedras.has(i) || otrosCambios.has(i) || (i >= Z_PRIMERO && i <= 391)) this.equipables.push(i);
    });
    this.equipablesSet = new Set(this.equipables);
  }

  especie(sp) { return Number.isInteger(sp) ? this.especies[sp] || null : null; }
  mov(id) { return Number.isInteger(id) ? this.movs[id] || null : null; }
  nombreEspecie(sp) { return this.especies[sp]?.n || '???'; }
  nombreMov(id) { return this.movs[id]?.n || '???'; }
  nombreHab(id) { return this.habilidades[id]?.n || '???'; }
  enHab(id) { return this.habilidades[id]?.en || ''; }
  nombreObj(id) { return id ? this.objetos[id]?.n || '' : ''; } // (el 0 es «sin objeto»: la ROM lo llama «????????»)
  enObj(id) { return this.objetos[id]?.en || ''; }
  idMov(en) { return this.movPorNombre.get(en) ?? -1; }
  idObj(en) { return this.objPorNombre.get(en) ?? -1; }
  precio(id) { const p = this.infoObj[id]?.p; return Number.isInteger(p) && p > 0 ? p : 0; }
  bolsillo(id) { return this.infoObj[id]?.b ?? 1; }
  descObj(id) { return typeof this.infoObj[id]?.d === 'string' ? this.infoObj[id].d : ''; }
  // nombre de un Maximovimiento o Gigamax (índice en la lista Max)
  nombreMax(i) { return this.zmax.max.es[i] || this.zmax.max.en[i] || 'Maximovimiento'; }
  nombreZ(i) { return this.zmax.z.es[i] || this.zmax.z.en[i] || 'Movimiento Z'; }
  esCristalZ(obj) { return obj >= Z_PRIMERO && obj <= 391; }
}

export function cargarDatos(carpeta) {
  if (!fs.existsSync(path.join(carpeta, 'especies.json'))) return null;
  return new DatosCombate(carpeta);
}
