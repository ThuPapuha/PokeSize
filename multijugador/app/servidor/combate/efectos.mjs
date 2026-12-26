// Efectos de los movimientos, por el número de efecto de la ROM de Quetzal (y por nombre en los
// casos que comparten número). Lo que no está aquí funciona como un golpe normal o "no hace nada".
import { T, TIPOS, OBJETIVO } from './datos.mjs';

// Movimientos de dos turnos (por nombre en inglés)
export const DOS_TURNOS = {
  'Razor Wind': { texto: '¡{} provocó un remolino!' },
  'Sky Attack': { texto: '¡{} está envuelto en una luz intensa!' },
  'Freeze Shock': { texto: '¡{} está envuelto en un aire gélido!' },
  'Ice Burn': { texto: '¡{} está envuelto en un aire gélido!' },
  'Skull Bash': { texto: '¡{} agachó la cabeza!', sube: { df: 1 } },
  'Solar Beam': { texto: '¡{} absorbió luz solar!', sol: true },
  'Solar Blade': { texto: '¡{} absorbió luz solar!', sol: true },
  Fly: { texto: '¡{} voló muy alto!', semi: 'vuela' },
  Bounce: { texto: '¡{} dio un gran salto!', semi: 'vuela' },
  'Sky Drop': { texto: '¡{} se elevó por los aires!', semi: 'vuela' },
  Dig: { texto: '¡{} se ocultó bajo tierra!', semi: 'excava' },
  Dive: { texto: '¡{} se sumergió!', semi: 'bucea' },
  'Shadow Force': { texto: '¡{} desapareció de repente!', semi: 'sombra' },
  'Phantom Force': { texto: '¡{} desapareció de repente!', semi: 'sombra' },
  Geomancy: { texto: '¡{} está absorbiendo energía!' },
  'Meteor Beam': { texto: '¡{} se está llenando de energía cósmica!', sube: { ae: 1 } },
  'Electro Shot': { texto: '¡{} está acumulando electricidad!', sube: { ae: 1 }, lluvia: true },
};

export const CURATIVOS = new Set(['Absorb', 'Mega Drain', 'Giga Drain', 'Drain Punch', 'Horn Leech', 'Leech Life', 'Draining Kiss',
  'Parabolic Charge', 'Oblivion Wing', 'Dream Eater', 'Recover', 'Slack Off', 'Heal Order', 'Soft-Boiled', 'Milk Drink', 'Roost',
  'Moonlight', 'Morning Sun', 'Synthesis', 'Shore Up', 'Wish', 'Rest', 'Heal Pulse', 'Floral Healng', 'Life Dew', 'Jungle Healng',
  'Lunar Blessing', 'Strength Sap', 'Purify', 'Healing Wish', 'Lunar Dance', 'Swallow', 'Matcha Gotcha']);

// Cambios de características de los movimientos de estado
// (los usa también la IA de combate/motor.mjs para saber qué hace un movimiento de estado)
export const PROPIO = {
  10: { at: 1 }, 11: { df: 1 }, 16: { ev: 1 }, 17: { ae: 3 }, 49: { at: 2 }, 50: { df: 2 }, 51: { ve: 2 }, 52: { ae: 2 }, 53: { de: 2 },
  106: { ev: 2 }, 151: { df: 1 }, 201: { df: 1, de: 1 }, 203: { at: 1, df: 1 }, 206: { ae: 1, de: 1 }, 207: { at: 1, ve: 1 },
  267: { at: 1, pr: 1 }, 268: { at: 1, ae: 1 }, 273: { ae: 1, de: 1, ve: 1 }, 274: { at: 1, df: 1, pr: 1 }, 285: { at: 1, ve: 2 },
  286: { df: 3 }, 294: { ve: 2 }, 387: { at: 1, df: 1, ve: 1 }, 389: { at: 1 }, 155: { df: 1, de: 1 }, 338: { ae: 2, de: 2, ve: 2 },
};
export const RIVAL = {
  18: { at: -1 }, 19: { df: -1 }, 21: { ae: -1 }, 23: { pr: -1 }, 57: { at: -2 }, 58: { df: -2 }, 59: { ve: -2 }, 60: { ae: -2 },
  61: { de: -2 }, 63: { ev: -2 }, 200: { at: -1, df: -1 }, 287: { at: -1, ae: -1 },
};
// Efectos secundarios (con probabilidad) de los movimientos de daño
const SEC_ESTADO = { 2: 'ven', 4: 'que', 5: 'con', 6: 'par', 197: 'tox', 341: 'dor', 384: 'dor', 400: 'que', 411: 'que', 395: 'ven', 192: 'par' };
const SEC_RIVAL = {
  67: { at: -1 }, 68: { df: -1 }, 69: { ve: -1 }, 70: { ae: -1 }, 71: { de: -1 }, 72: { pr: -1 }, 229: { ve: -1 }, 255: { de: -2 },
  354: { df: -1 }, 412: { ve: -1 },
};
const SEC_PROPIO = {
  135: { df: 1 }, 136: { at: 1 }, 137: { at: 1, df: 1, ae: 1, de: 1, ve: 1 }, 272: { ve: 1 }, 318: { ae: 1 }, 309: { df: 2 },
  363: { ve: 1 }, 386: { ae: 1 },
};
// Bajadas propias que siempre ocurren tras golpear
const DESPUES_PROPIO = {
  94: { ve: -1 }, 177: { at: -1, df: -1 }, 199: { ae: -2 }, 279: { df: -1, de: -1 }, 322: { df: -1, de: -1, ve: -1 },
  342: { df: -1 }, 362: { df: -1 }, 404: { ve: -2 }, 405: { ae: -1 },
};
const RETROCESO = { 31: 0, 90: 0, 153: 0, 432: 0 }; // retroceso con la probabilidad del movimiento
const CONFUNDE = new Set([75, 269, 402]);
const ESTADO_POR_ARG = { 0x10: 'que', 0x40: 'par', 0x20: 'con', 0x08: 'ven', 0x80: 'tox' };
const PROTECCIONES = {
  Protect: 'proteccion', Detect: 'proteccion', 'King’s Shield': 'escudo_real', 'Spiky Shield': 'barrera_espinosa',
  'Baneful Bunker': 'bunker', Obstruct: 'obstruccion', 'Silk Trap': 'telatrampa', 'Burning Bulwark': 'llama',
  'Wide Guard': 'amplia', 'Quick Guard': 'rapida', 'Crafty Shield': 'artera', 'Mat Block': 'proteccion',
};
const NO_METRONOMO = new Set(['Metronome', 'Struggle', 'Sketch', 'Mimic', 'Sleep Talk', 'Assist', 'Copycat', 'Mirror Move', 'Me First',
  'Protect', 'Detect', 'Endure', 'King’s Shield', 'Spiky Shield', 'Baneful Bunker', 'Obstruct', 'Transform', 'Counter', 'Mirror Coat',
  'Focus Punch', 'Snatch', 'Helping Hand', 'Follow Me', 'Rage Powder', 'Trick', 'Switcheroo', 'Destiny Bond', 'Thief', 'Covet', 'Chatter']);

const fallo = (b) => { b.t('¡Pero falló!'); return false; };

function contarEtapasPositivas(p) { return Object.values(p.v.etapas).reduce((a, s) => a + Math.max(0, s), 0); }

// Usa otro movimiento (Metrónomo, Sonámbulo, Adaptación...)
function usarOtro(b, p, id) {
  const d = b.datos.mov(id);
  if (!d) return fallo(b);
  const uso = b.prepararUso(p, { i: -2 });
  Object.assign(uso, {
    id, base: d, nombre: d.n, tipo: b.tipoMov(p, d), cat: d.c, poder: d.p, prec: d.a, prioridad: d.pr, banderas: d.f, ef: d.ef,
    sec: d.s, ar: d.ar, golpes: d.g || 1, objetivo: d.o,
  });
  b.t(`¡${b.Nombre(p)} usó ${d.n}!`);
  b.ev.push({ e: 'usa', l: p.lado, m: d.n, t: uso.tipo, c: uso.cat, a: id });
  return b.resolverMovimiento(p, uso);
}

function forzarCambio(b, p, r) {
  if (r.dmax || r.v.raiz) return fallo(b);
  const lr = b.lado(r), lp = b.lado(p);
  if (lr.salvaje || lp.salvaje) {
    b.t(lr.salvaje ? `¡${b.Nombre(r)} salió huyendo!` : `¡${b.Nombre(r)} fue arrastrado lejos!`);
    b.terminar(null, 'huida');
    return true;
  }
  const opciones = lr.equipo.map((x, i) => (x.ps > 0 && i !== lr.activo && !lr.puestos?.includes(i) ? i : -1)).filter((i) => i >= 0);
  if (!opciones.length) return fallo(b);
  b.salir(r);
  b.ev.push({ e: 'sale', l: lr.i });
  b.entrar(lr.i, b.azar.elegir(opciones));
  b.t(`¡${b.Nombre(b.activo(lr.i))} fue arrastrado al combate!`);
  b.alEntrar([b.activo(lr.i)]);
  return true;
}

function quitarTrampas(b, lado) {
  const c = lado.cond;
  const habia = c.rocas || c.puas || c.puasToxicas || c.red;
  c.rocas = false; c.puas = 0; c.puasToxicas = 0; c.red = false;
  return habia;
}

function curarPorClima(b, p) {
  const c = b.climaActivo();
  const frac = c === 'sol' ? 2 / 3 : c ? 1 / 4 : 1 / 2;
  return b.curar(p, p.stats.ps * frac) > 0;
}

// Movimientos de estado. p usa el movimiento contra r (r === p si es sobre sí mismo).
export function efectoDeEstado(b, p, r, uso) {
  const ef = uso.ef, n = uso.base.en;
  const lp = b.lado(p), lr = b.lado(r);
  if (uso.zEspecial === 'evoboost') return b.etapas(p, { at: 2, df: 2, ae: 2, de: 2, ve: 2 }, p);
  if (PROPIO[ef]) {
    if (ef === 338 && false) return false;
    return b.etapas(p, PROPIO[ef], p);
  }
  if (RIVAL[ef]) return b.etapas(r, RIVAL[ef], p);
  switch (ef) {
    case 1: case 383: return b.ponerEstado(r, 'dor', p);
    case 33: return b.ponerEstado(r, 'tox', p);
    case 65: return b.ponerEstado(r, 'ven', p);
    case 66: return b.ponerEstado(r, 'par', p);
    case 162: return b.ponerEstado(r, 'que', p);
    case 48: case 194: return b.confundir(r, p);
    case 116: { const ok = b.etapas(r, { at: 2 }, p); return b.confundir(r, p) || ok; }
    case 161: { const ok = b.etapas(r, { ae: 1 }, p); return b.confundir(r, p) || ok; }
    case 25:
      for (const l of b.lados) { const x = b.activo(l.i); if (x?.v) for (const s in x.v.etapas) x.v.etapas[s] = 0; }
      b.t('¡Se eliminaron todos los cambios de características!');
      return true;
    case 28: return forzarCambio(b, p, r);
    case 32: case 152: case 232: case 439: {
      const curado = b.curar(p, p.stats.ps / 2);
      if (ef === 232 && curado && b.tieneTipo(p, T.VOLADOR)) p.v.tiposExtra = null;
      return curado > 0;
    }
    case 129: case 130: case 131: return curarPorClima(b, p);
    case 337: return b.curar(p, p.stats.ps * (b.climaActivo() === 'arena' ? 2 / 3 : 1 / 2)) > 0;
    case 345: return b.curar(p, p.stats.ps / 4) > 0;
    case 35: case 64: case 311: {
      const k = ef === 35 ? 'pantallaLuz' : ef === 64 ? 'reflejo' : 'veloAurora';
      if (lp.cond[k]) return fallo(b);
      if (ef === 311 && !['granizo', 'nieve'].includes(b.climaActivo())) return fallo(b);
      lp.cond[k] = b.obj(p) === 'Light Clay' ? 8 : 5;
      b.t({ pantallaLuz: '¡Pantalla de Luz aumentó la Defensa Especial del equipo!', reflejo: '¡Reflejo aumentó la Defensa del equipo!', veloAurora: '¡Velo Aurora protege al equipo!' }[k]);
      return true;
    }
    case 37:
      if (p.ps === p.stats.ps || ['Insomnia', 'Vital Spirit'].includes(b.hab(p))) return fallo(b);
      p.estado = null;
      b.ponerEstado(p, 'dor', null, { mostrar: false, turnos: 3 });
      b.t(`¡${b.Nombre(p)} se echó a dormir!`);
      b.curar(p, p.stats.ps, null);
      return true;
    case 45: lp.cond.neblina = 5; b.t('¡El equipo está envuelto en neblina!'); return true;
    case 46:
      if (p.v.critico >= 2) return fallo(b);
      p.v.critico += 2;
      b.t(`¡${b.Nombre(p)} se está preparando para el combate!`);
      return true;
    case 77: {
      const coste = Math.floor(p.stats.ps / 4);
      if (p.v.sustituto || p.ps <= coste) return fallo(b);
      b.quitarPs(p, coste);
      p.v.sustituto = coste;
      b.t(`¡${b.Nombre(p)} creó un sustituto!`);
      b.ev.push({ e: 'sustituto', l: p.lado, si: true });
      return true;
    }
    case 81: {
      const ids = [];
      b.datos.movs.forEach((m, id) => { if (id && m.en && !NO_METRONOMO.has(m.en) && m.pp) ids.push(id); });
      return usarOtro(b, p, b.azar.elegir(ids));
    }
    case 82:
      if (b.tieneTipo(r, T.PLANTA) || r.v.drenadoras) { b.t(`No afecta ${b.a(r)}...`); return false; }
      r.v.drenadoras = true;
      b.t(`¡${b.Nombre(r)} fue infectado!`);
      return true;
    case 83: b.t('¡Pero no pasó nada!'); return true;
    case 84:
      if (!r.v.ultimoMov || r.v.anulado) return fallo(b);
      r.v.anulado = { id: r.v.ultimoMov, turnos: 4 };
      b.t(`¡Se anuló ${b.datos.nombreMov(r.v.ultimoMov)} ${b.de(r)}!`);
      return true;
    case 88:
      if (!r.v.ultimoMov || r.v.otraVez || r.dmax) return fallo(b);
      r.v.otraVez = { id: r.v.ultimoMov, turnos: 3 };
      b.t(`¡${b.Nombre(r)} sufre los efectos de Otra Vez!`);
      return true;
    case 89: {
      const media = Math.floor((p.ps + r.ps) / 2);
      p.ps = Math.min(p.stats.ps, media); r.ps = Math.min(r.stats.ps, media);
      b.evPs(p); b.evPs(r);
      b.t('¡Los dos Pokémon compartieron sus PS!');
      return true;
    }
    case 30: case 91: case 208: {
      const tipo = ef === 208 ? T.NORMAL : b.datos.mov(p.movs[0].id).t;
      if (p.tera) return fallo(b);
      p.tipos = [tipo];
      b.t(`¡${b.Nombre(p)} ahora es de tipo ${TIPOS[tipo]}!`);
      return true;
    }
    case 92: p.v.apuntado = true; b.t(`¡${b.Nombre(p)} fijó su objetivo en ${b.nombre(r)}!`); return true;
    case 95: {
      if (p.estado !== 'dor') return fallo(b);
      const otros = p.movs.filter((m) => !['Sleep Talk', 'Focus Punch', 'Bide', 'Uproar'].includes(b.datos.mov(m.id).en) && !DOS_TURNOS[b.datos.mov(m.id).en]);
      if (!otros.length) return fallo(b);
      return usarOtro(b, p, b.azar.elegir(otros).id);
    }
    case 96: b.t(`¡${b.Nombre(p)} quiere llevarse a su rival consigo!`); return true;
    case 98: {
      const m = r.movs.find((x) => x.id === r.v.ultimoMov);
      if (!m || !m.pp) return fallo(b);
      m.pp = Math.max(0, m.pp - 4);
      b.t(`¡Rencor redujo los PP de ${b.datos.nombreMov(m.id)} ${b.de(r)}!`);
      return true;
    }
    case 100: {
      for (const x of lp.equipo) if (x.estado) { x.estado = null; x.sueno = 0; }
      b.ev.push({ e: 'est', l: p.lado, est: null });
      b.t('¡El equipo se curó de todos sus problemas de estado!');
      return true;
    }
    case 104:
      if (r.v.sinSalida) return fallo(b);
      r.v.sinSalida = true;
      b.t(`¡${b.Nombre(r)} ya no puede escapar!`);
      return true;
    case 107:
      if (b.tieneTipo(p, T.FANTASMA)) {
        if (r.v.maldito) return fallo(b);
        b.quitarPs(p, Math.floor(p.stats.ps / 2));
        r.v.maldito = true;
        b.t(`¡${b.Nombre(p)} sacrificó parte de sus PS y maldijo ${b.a(r)}!`);
        return true;
      }
      return b.etapas(p, { ve: -1, at: 1, df: 1 }, p);
    case 108:
      if (!lp.equipo.some((x, i) => x.ps > 0 && i !== lp.activo)) return fallo(b);
      lp.cond.deseoCuracion = true;
      b.quitarPs(p, p.ps);
      return true;
    case 109: return proteger(b, p, n);
    case 323:
      if (p.v.entro < b.turno - 1) return fallo(b);
      return proteger(b, p, n);
    case 110:
      if ((lr.cond.puas || 0) >= 3) return fallo(b);
      lr.cond.puas = (lr.cond.puas || 0) + 1;
      b.t(`¡El equipo de ${lr.nombre} está rodeado de púas!`);
      return true;
    case 242:
      if ((lr.cond.puasToxicas || 0) >= 2) return fallo(b);
      lr.cond.puasToxicas = (lr.cond.puasToxicas || 0) + 1;
      b.t(`¡El equipo de ${lr.nombre} está rodeado de púas tóxicas!`);
      return true;
    case 244:
      if (lr.cond.rocas) return fallo(b);
      lr.cond.rocas = true;
      b.t(`¡El equipo de ${lr.nombre} está rodeado de piedras puntiagudas!`);
      return true;
    case 251:
      if (lr.cond.red) return fallo(b);
      lr.cond.red = true;
      b.t(`¡Una red viscosa se extiende a los pies del equipo de ${lr.nombre}!`);
      return true;
    case 113: return b.ponerClima('arena', p) || fallo(b);
    case 133: return b.ponerClima('lluvia', p) || fallo(b);
    case 134: return b.ponerClima('sol', p) || fallo(b);
    case 159: return b.ponerClima('granizo', p) || fallo(b);
    case 398: return b.ponerClima('nieve', p) || fallo(b);
    case 410: b.ponerClima('nieve', p); b.pivotar(p); return true;
    case 263: return b.ponerTerreno('niebla', p) || fallo(b);
    case 264: return b.ponerTerreno('hierba', p) || fallo(b);
    case 265: return b.ponerTerreno('electrico', p) || fallo(b);
    case 266: return b.ponerTerreno('psiquico', p) || fallo(b);
    case 114: p.v.aguante = true; b.t(`¡${b.Nombre(p)} se prepara para aguantar!`); return true;
    case 118: case 128: case 105: case 160: case 187: case 189: case 190: case 196: case 205: case 234: case 236:
    case 239: case 240: case 245: case 253: case 259: case 260: case 275: case 303: case 304: case 305: case 306:
    case 316: case 317: case 326: case 329: case 330: case 339: case 340: case 379: case 388: case 423: case 43:
      b.t('No tuvo ningún efecto.');
      return true;
    case 122:
      if (lp.cond.velo) return fallo(b);
      lp.cond.velo = 5;
      b.t('¡El equipo está protegido por un velo místico!');
      return true;
    case 124: case 148:
      if (lr.salvaje && ef === 148) { b.t(`¡${b.Nombre(p)} se teletransportó lejos!`); b.terminar(null, 'huida'); return true; }
      if (!lp.equipo.some((x, i) => x.ps > 0 && i !== lp.activo)) return fallo(b);
      b.pivotar(p);
      return true;
    case 139:
      if (p.ps <= p.stats.ps / 2 || p.v.etapas.at >= 6) return fallo(b);
      b.quitarPs(p, Math.floor(p.stats.ps / 2));
      p.v.etapas.at = 6;
      b.t(`¡${b.Nombre(p)} redujo sus PS y subió su Ataque al máximo!`);
      return true;
    case 140:
      p.v.etapas = { ...r.v.etapas };
      b.t(`¡${b.Nombre(p)} copió los cambios de características ${b.de(r)}!`);
      return true;
    case 157: return b.curar(p, p.stats.ps / 2) > 0;
    case 156: return fallo(b);
    case 158:
      r.habilidad = b.datos.habilidades.findIndex((h) => h.en === 'Insomnia');
      b.t(`¡${b.Nombre(r)} ahora tiene Insomnio!`);
      if (r.estado === 'dor') b.curarEstado(r);
      return true;
    case 163:
      b.etapas(r, { at: -2, ae: -2 }, p);
      b.quitarPs(p, p.ps);
      return true;
    case 167: case 171: case 175: case 179: case 295: case 346: case 396: case 430: case 26: case 56: case 80: case 93: case 9: case 271:
      return fallo(b);
    case 168: return usarOtro(b, p, b.datos.idMov('Tri Attack'));
    case 169: p.v.carga = true; b.t(`¡${b.Nombre(p)} se ha cargado de energía!`); b.etapas(p, { de: 1 }, p); return true;
    case 170:
      if (r.v.mofa) return fallo(b);
      r.v.mofa = 3;
      b.t(`¡${b.Nombre(r)} se dejó llevar por la Mofa!`);
      return true;
    case 172: {
      if (!p.objeto && !r.objeto) return fallo(b);
      [p.objeto, r.objeto] = [r.objeto, p.objeto];
      b.t(`¡${b.Nombre(p)} intercambió objetos con ${b.nombre(r)}!`);
      if (p.objeto) b.t(`¡${b.Nombre(p)} obtuvo ${b.datos.nombreObj(p.objeto)}!`);
      if (r.objeto) b.t(`¡${b.Nombre(r)} obtuvo ${b.datos.nombreObj(r.objeto)}!`);
      p.v.eleccion = null; r.v.eleccion = null;
      return true;
    }
    case 173:
      p.habilidad = r.habilidad;
      b.t(`¡${b.Nombre(p)} copió ${b.datos.nombreHab(r.habilidad)}!`);
      return true;
    case 174:
      b.campo.deseo.push({ turno: b.turno + 1, lado: p.lado, ps: p.stats.ps / 2, nombre: b.nombre(p) });
      b.t(`¡${b.Nombre(p)} pidió un deseo!`);
      return true;
    case 176: p.v.raiz = true; b.t(`¡${b.Nombre(p)} echó raíces!`); return true;
    case 237: p.v.anillo = true; b.t(`¡${b.Nombre(p)} se rodeó de un velo de agua!`); return true;
    case 178: p.v.protegido = 'artera'; b.t(`¡${b.Nombre(p)} se protegió con un manto mágico!`); return true;
    case 182:
      if (r.estado || r.v.bostezo || !b.puedeEstado(r, 'dor', p, false)) return fallo(b);
      r.v.bostezo = 2;
      b.t(`¡${b.Nombre(p)} hizo que ${b.nombre(r)} se adormilara!`);
      return true;
    case 186: {
      [p.habilidad, r.habilidad] = [r.habilidad, p.habilidad];
      b.t(`¡${b.Nombre(p)} intercambió su habilidad con ${b.nombre(r)}!`);
      return true;
    }
    case 188:
      if (!['par', 'que', 'ven', 'tox'].includes(p.estado)) return fallo(b);
      return b.curarEstado(p, `¡${b.Nombre(p)} se curó!`);
    case 233:
      if (b.campo.gravedad) return fallo(b);
      b.campo.gravedad = 5;
      b.t('¡La gravedad se intensificó!');
      return true;
    case 235:
      if (lp.cond.vientoAfin) return fallo(b);
      lp.cond.vientoAfin = 4;
      b.t('¡Sopla un viento afín a favor del equipo!');
      return true;
    case 238:
      b.campo.espacioRaro = b.campo.espacioRaro ? 0 : 5;
      b.t(b.campo.espacioRaro ? `¡${b.Nombre(p)} alteró las dimensiones!` : 'Las dimensiones volvieron a la normalidad.');
      return true;
    case 241:
      if (p.v.levita) return fallo(b);
      p.v.levita = 5;
      b.t(`¡${b.Nombre(p)} levita gracias a un campo electromagnético!`);
      return true;
    case 243:
      r.v.sinHabilidad = true;
      b.t(`¡La habilidad ${b.de(r)} quedó anulada!`);
      return true;
    case 246: case 247: case 248: {
      const claves = ef === 246 ? ['at', 'ae'] : ef === 247 ? ['df', 'de'] : Object.keys(p.v.etapas);
      for (const k of claves) [p.v.etapas[k], r.v.etapas[k]] = [r.v.etapas[k], p.v.etapas[k]];
      b.t(`¡${b.Nombre(p)} intercambió cambios de características con ${b.nombre(r)}!`);
      return true;
    }
    case 249: case 250: case 301: case 308: return fallo(b);
    case 256:
      r.habilidad = b.datos.habilidades.findIndex((h) => h.en === 'Simple');
      b.t(`¡${b.Nombre(r)} ahora tiene la habilidad Simple!`);
      return true;
    case 257:
      r.habilidad = p.habilidad;
      b.t(`¡${b.Nombre(r)} ahora tiene ${b.datos.nombreHab(p.habilidad)}!`);
      return true;
    case 258: return b.curar(r, r.stats.ps / 2) > 0;
    case 262:
      for (const s in r.v.etapas) r.v.etapas[s] = -r.v.etapas[s];
      b.t(`¡Los cambios de características ${b.de(r)} se invirtieron!`);
      return true;
    case 276:
      if (p.tera) return fallo(b);
      p.tipos = [...b.tiposDe(r)];
      b.t(`¡${b.Nombre(p)} copió el tipo ${b.de(r)}!`);
      return true;
    case 277: {
      const tipo = n === 'Magic Powder' ? T.PSIQUICO : T.AGUA;
      if (r.tera) return fallo(b);
      r.tipos = [tipo];
      b.t(`¡${b.Nombre(r)} ahora es de tipo ${TIPOS[tipo]}!`);
      return true;
    }
    case 278: return b.etapas(p, b.climaActivo() === 'sol' ? { at: 2, ae: 2 } : { at: 1, ae: 1 }, p);
    case 284: { b.etapas(p, { df: -1, de: -1 }, p); return b.etapas(p, { at: 2, ae: 2, ve: 2 }, p); }
    case 288:
      if (!['ven', 'tox'].includes(r.estado)) return fallo(b);
      return b.etapas(r, { at: -1, ae: -1, ve: -1 }, p);
    case 289: { const ok = b.ponerEstado(r, 'ven', p, { mostrar: false }); return b.etapas(r, { ve: -1 }, p) || ok; }
    case 296: {
      quitarTrampas(b, lp); quitarTrampas(b, lr);
      lr.cond.reflejo = 0; lr.cond.pantallaLuz = 0; lr.cond.veloAurora = 0;
      b.etapas(r, { ev: -1 }, p);
      b.t('¡Se despejó el terreno!');
      return true;
    }
    case 300:
      if (!p.estado || r.estado) return fallo(b);
      if (!b.ponerEstado(r, p.estado, p)) return false;
      b.curarEstado(p);
      return true;
    case 312: {
      const tipo = n === 'Trick-Or-Treat' ? T.FANTASMA : T.PLANTA;
      if (b.tieneTipo(r, tipo)) return fallo(b);
      r.v.tiposExtra = [tipo];
      b.t(`¡${b.Nombre(r)} ahora también es de tipo ${TIPOS[tipo]}!`);
      return true;
    }
    case 315: {
      const opciones = Object.keys(p.v.etapas).filter((s) => p.v.etapas[s] < 6);
      if (!opciones.length) return fallo(b);
      return b.etapas(p, { [b.azar.elegir(opciones)]: 2 }, p);
    }
    case 320: b.etapas(r, { at: -1, ae: -1 }, p); b.pivotar(p); return true;
    case 328: p.v.focoLaser = true; b.t(`¡${b.Nombre(p)} se concentró al máximo!`); return true;
    case 333: {
      const at = b.stat(r, 'at');
      b.etapas(r, { at: -1 }, p);
      b.curar(p, at, null);
      return true;
    }
    case 335:
      if (!r.estado) return fallo(b);
      b.curarEstado(r, `¡${b.Nombre(r)} se curó!`);
      b.curar(p, p.stats.ps / 2, null);
      return true;
    case 350: return b.etapas(r, { at: 2, ae: 2 }, p);
    case 353: return b.etapas(p, { df: 2 }, p);
    case 368: p.v.sinSalida = true; return b.etapas(p, { at: 1, df: 1, ae: 1, de: 1, ve: 1 }, p);
    case 369: r.v.tarShot = true; b.etapas(r, { ve: -1 }, p); b.t(`¡${b.Nombre(r)} se volvió débil al fuego!`); return true;
    case 371: r.v.sinSalida = true; b.t(`¡${b.Nombre(r)} quedó atrapado por la presa!`); return b.etapas(r, { df: -1, de: -1 }, p);
    case 372:
      if (p.ps <= p.stats.ps / 3) return fallo(b);
      b.quitarPs(p, Math.floor(p.stats.ps / 3));
      return b.etapas(p, { at: 1, df: 1, ae: 1, de: 1, ve: 1 }, p);
    case 401: { b.curarEstado(p); return b.etapas(p, { ae: 1, de: 1 }, p); }
    case 422: { b.etapas(r, { at: 2 }, p); return b.etapas(r, { df: -2 }, p); }
    case 424:
      if (p.ps <= p.stats.ps / 2) return fallo(b);
      b.quitarPs(p, Math.floor(p.stats.ps / 2));
      return b.etapas(p, { at: 2, ae: 2, ve: 2 }, p);
    case 425: {
      const coste = Math.ceil(p.stats.ps / 2);
      if (p.ps <= coste || !lp.equipo.some((x, i) => x.ps > 0 && i !== lp.activo)) return fallo(b);
      b.quitarPs(p, coste);
      b.t(`¡${b.Nombre(p)} se desprendió de su cola para crear un señuelo!`);
      b.pivotar(p);
      return true;
    }
    case 426: {
      quitarTrampas(b, lp); quitarTrampas(b, lr);
      if (r.v.sustituto) { r.v.sustituto = 0; b.ev.push({ e: 'sustituto', l: r.lado, si: false }); }
      if (p.v.sustituto) { p.v.sustituto = 0; b.ev.push({ e: 'sustituto', l: p.lado, si: false }); }
      b.t('¡Se ordenó todo el campo!');
      return b.etapas(p, { at: 1, ve: 1 }, p);
    }
    default:
      b.t('No tuvo ningún efecto.');
      return true;
  }
}

function proteger(b, p, n) {
  const seguidos = PROTECCIONES[b.datos.mov(p.v.ultimoMovAnterior)?.en] ? p.v.protegerSeguidos : 0;
  if (!b.cola.some((x) => x.tipo === 'mov') && !['Wide Guard', 'Quick Guard', 'Crafty Shield'].includes(n)) {
    // es el último en moverse: Protección falla
    p.v.protegerSeguidos = 0;
    return fallo(b);
  }
  if (seguidos && b.azar.siguiente() >= 1 / 3 ** seguidos) { p.v.protegerSeguidos = 0; return fallo(b); }
  p.v.protegerSeguidos = seguidos + 1;
  const tipo = PROTECCIONES[n] || 'proteccion';
  p.v.protegido = ['amplia', 'rapida', 'artera'].includes(tipo) ? tipo : 'proteccion';
  p.v.protegidoTipo = tipo;
  b.t(`¡${b.Nombre(p)} se está protegiendo!`);
  return true;
}

// Comprobaciones antes de golpear (true = sigue). Si falla, escribe el motivo.
export function antesDeGolpear(b, p, r, uso) {
  const ef = uso.ef, n = uso.base.en;
  if (uso.z || uso.max) return true;
  if (ef === 153 && p.v.entro < b.turno - 1) return fallo(b);
  if (ef === 254) {
    const a = b.lados[r.lado].eleccion;
    const suyo = a?.tipo === 'mov' && r.movs[a.i] ? b.datos.mov(r.movs[a.i].id) : null;
    if (!suyo || suyo.c === 2 || r.v.movio === b.turno) return fallo(b);
  }
  if (ef === 8 && r.estado !== 'dor') { b.t(`No afecta ${b.a(r)}...`); return false; }
  if (ef === 299 && !b.tiposDe(p).some((t) => b.tieneTipo(r, t))) { b.t(`No afecta ${b.a(r)}...`); return false; }
  if (ef === 370 && !r.objeto) return fallo(b);
  if (ef === 210 && !p.objeto) return fallo(b);
  if (ef === 280 && p.movs.length < 2) return fallo(b);
  if (ef === 382 && !b.campo.terreno) return fallo(b);
  if (ef === 38 && (b.habDef(r, p) === 'Sturdy' || r.dmax)) { b.t(`¡${b.Nombre(r)} no se ve afectado!`); return false; }
  if (ef === 191 && r.dmax) return fallo(b);
  if (ef === 181 || n === 'Raging Bull') {
    const c = b.lado(r).cond;
    if (c.reflejo || c.pantallaLuz || c.veloAurora) { c.reflejo = 0; c.pantallaLuz = 0; c.veloAurora = 0; b.t('¡Se rompieron las barreras!'); }
  }
  if (ef === 321) {
    let robo = false;
    for (const s in r.v.etapas) if (r.v.etapas[s] > 0) { p.v.etapas[s] = Math.min(6, p.v.etapas[s] + r.v.etapas[s]); r.v.etapas[s] = 0; robo = true; }
    if (robo) b.t(`¡${b.Nombre(p)} robó las mejoras ${b.de(r)}!`);
  }
  if (ef === 144) {
    if (b.campo.futuro.some((f) => f.contra === r.lado)) return fallo(b);
    const res = b.danoDe(p, r, uso, undefined, 0);
    b.campo.futuro.push({ turno: b.turno + 2, contra: r.lado, dano: res.dano, nombre: uso.nombre });
    b.t(`¡${b.Nombre(p)} previó un ataque!`);
    return false;
  }
  return true;
}

// Potencia variable o daño fijo. Devuelve: número (daño fijo), { poder }, false (falla) o undefined.
export function poderVariable(b, p, r, uso) {
  const ef = uso.ef, base = uso.poder;
  if (uso.fijo === 'tres_cuartos') return Math.max(1, Math.floor((r.ps * 3) / 4));
  if (uso.z || uso.max) return undefined;
  const porcion = (a, c) => Math.max(1, Math.floor(a / c));
  switch (ef) {
    case 38: return r.ps;
    case 40: return porcion(r.ps, 2);
    case 41: return 40;
    case 127: return 20;
    case 85: return p.nivel;
    case 86: return Math.max(1, Math.floor((p.nivel * (50 + b.azar.entero(101))) / 100));
    case 87: case 141: case 252: {
      const d = p.v.danoTurno;
      if (!d || !d.dano || d.de === p) return fallo(b);
      if (ef === 87 && !d.fisico) return fallo(b);
      if (ef === 141 && d.fisico) return fallo(b);
      return Math.floor(d.dano * (ef === 252 ? 1.5 : 2));
    }
    case 184: return r.ps > p.ps ? r.ps - p.ps : fallo(b);
    case 292: { const d = p.ps; b.quitarPs(p, p.ps); return d; }
    case 97: {
      const x = Math.floor((48 * p.ps) / p.stats.ps);
      return { poder: x >= 33 ? 20 : x >= 17 ? 40 : x >= 10 ? 80 : x >= 5 ? 100 : x >= 2 ? 150 : 200 };
    }
    case 119: return { poder: 102 };
    case 121: return { poder: 1 };
    case 120: return { poder: b.azar.elegir([40, 40, 80, 80, 120]) };
    case 123: {
      const r100 = b.azar.entero(100);
      return { poder: r100 < 5 ? 10 : r100 < 15 ? 30 : r100 < 35 ? 50 : r100 < 65 ? 70 : r100 < 85 ? 90 : r100 < 95 ? 110 : 150 };
    }
    case 132: return { poder: 60 };
    case 164: return { poder: p.estado ? base * 2 : base };
    case 166: return { poder: r.estado === 'par' ? base * 2 : base };
    case 212: return { poder: r.estado === 'dor' ? base * 2 : base };
    case 180: return { poder: p.v.golpeado ? base * 2 : base };
    case 183: return { poder: r.objeto && !b.datos.esCristalZ(r.objeto) ? Math.floor(base * 1.5) : base };
    case 185: return { poder: Math.max(1, Math.floor((base * p.ps) / p.stats.ps)) };
    case 191: {
      const kg = r.peso / 10;
      return { poder: kg < 10 ? 20 : kg < 25 ? 40 : kg < 50 ? 60 : kg < 100 ? 80 : kg < 200 ? 100 : 120 };
    }
    case 198: return { poder: b.climaActivo() ? 100 : 50 };
    case 213: return { poder: Math.max(1, Math.floor(((uso.base.en === 'Hard Press' ? 100 : 120) * r.ps) / r.stats.ps)) };
    case 214: case 400: return { poder: r.estado ? base * 2 : base };
    case 227: case 395: return { poder: ['ven', 'tox'].includes(r.estado) ? base * 2 : base };
    case 215: return { poder: r.v.golpeado ? base * 2 : base };
    case 216: {
      const m = p.movs.find((x) => x.id === uso.id);
      const pp = m ? m.pp : 5;
      return { poder: pp >= 4 ? 40 : pp === 3 ? 50 : pp === 2 ? 60 : pp === 1 ? 80 : 200 };
    }
    case 217: return { poder: p.objeto ? base : base * 2 };
    case 218: {
      if (r.dmax) return fallo(b);
      const x = p.peso / Math.max(1, r.peso);
      return { poder: x >= 5 ? 120 : x >= 4 ? 100 : x >= 3 ? 80 : x >= 2 ? 60 : 40 };
    }
    case 219: return { poder: Math.min(200, 60 + 20 * contarEtapasPositivas(r)) };
    case 220: return { poder: 20 + 20 * contarEtapasPositivas(p) };
    case 221: {
      const x = b.velocidad(p) / Math.max(1, b.velocidad(r));
      return { poder: x >= 4 ? 150 : x >= 3 ? 120 : x >= 2 ? 80 : x >= 1 ? 60 : 40 };
    }
    case 222: return { poder: Math.min(150, Math.floor((25 * b.velocidad(r)) / Math.max(1, b.velocidad(p))) + 1) };
    case 224: return { poder: r.v.movio === b.turno ? base * 2 : base };
    case 226: return { poder: r.ps * 2 <= r.stats.ps ? base * 2 : base };
    case 324: return { poder: p.v.fallo ? base * 2 : base };
    case 347: return { poder: p.v.bajaron ? base * 2 : base };
    case 366: return { poder: b.campo.terreno && b.enSuelo(p) ? base * 2 : base };
    case 373: return { poder: r.v.movio !== b.turno ? base * 2 : base };
    case 375: return { poder: b.campo.terreno === 'psiquico' && b.enSuelo(p) ? Math.floor(base * 1.5) : base };
    case 377: return { poder: b.campo.terreno === 'electrico' && b.enSuelo(r) ? base * 2 : base };
    case 391: return { poder: b.campo.terreno === 'electrico' ? Math.floor(base * 1.5) : base };
    case 416: return { poder: Math.min(350, 50 + 50 * p.golpesRecibidos) };
    case 420: return { poder: Math.min(5050, 50 + 50 * b.lado(p).equipo.filter((x) => x.ps <= 0).length) };
    case 429: if (b.azar.prob(30)) { b.t(`¡${b.Nombre(p)} lo está dando todo!`); return { poder: base * 2 }; } return undefined;
    case 210: return { poder: 30 };
    case 149: return { poder: 20 };
    default: return base > 1 ? undefined : { poder: Math.max(1, base) };
  }
}

// Después de golpear: drenaje, retroceso, efectos secundarios...
export function efectoTrasGolpe(b, p, r, uso, total) {
  const ef = uso.ef, n = uso.base.en;
  if (uso.zEspecial) {
    if (uso.zEspecial === 'par' && r.ps > 0) b.ponerEstado(r, 'par', p, { mostrar: false });
    if (uso.zEspecial === 'campo_psiquico') b.ponerTerreno('psiquico', p);
    if (uso.zEspecial === 'quitar_campo' && b.campo.terreno) { b.campo.terreno = null; b.ev.push({ e: 'terreno', c: null }); }
    if (uso.zEspecial === 'todo_mas' && p.ps > 0) b.etapas(p, { at: 1, df: 1, ae: 1, de: 1, ve: 1 }, p);
    return;
  }
  if (uso.z || uso.max) return;
  const hp = b.hab(p);
  // drenaje
  if ((ef === 3 || ef === 8 || ef === 411) && total > 0 && p.ps > 0) {
    let cura = Math.max(1, Math.floor((total * (uso.ar || 50)) / 100));
    if (b.obj(p) === 'Big Root') cura = Math.floor(cura * 1.3);
    if (b.hab(r) === 'Liquid Ooze') b.danoIndirecto(p, cura, `¡${b.Nombre(p)} absorbió el lodo líquido!`);
    else b.curar(p, cura, `¡${b.Nombre(r)} perdió energía!`);
  }
  // retroceso por daño
  const fraccion = { 47: 1 / 4, 193: 1 / 3, 281: 1 / 3, 283: 1 / 2 }[ef];
  if (fraccion && total > 0 && p.ps > 0 && hp !== 'Rock Head' && hp !== 'Magic Guard') {
    b.t(`¡${b.Nombre(p)} se ha hecho daño por el retroceso!`);
    b.quitarPs(p, Math.max(1, Math.floor(total * fraccion)));
  }
  if (ef === 352 && p.ps > 0) { b.t(`¡${b.Nombre(p)} se ha hecho daño por el retroceso!`); b.quitarPs(p, Math.max(1, Math.floor(p.stats.ps / 4))); }
  if ([334, 380, 436].includes(ef) && p.ps > 0 && hp !== 'Magic Guard') b.quitarPs(p, Math.ceil(p.stats.ps / 2));
  if (ef === 7 && p.ps > 0) b.quitarPs(p, p.ps);
  if (DESPUES_PROPIO[ef] && p.ps > 0 && total > 0) b.etapas(p, DESPUES_PROPIO[ef], p);
  if (ef === 27 && !p.v.bloqueado && p.ps > 0) p.v.bloqueado = { id: uso.id, turnos: b.azar.rango(1, 2) };
  if (ef === 78 && p.ps > 0) p.v.recarga = true;
  if (ef === 336) { p.tipos = p.tipos.filter((t) => t !== T.FUEGO); b.t(`¡${b.Nombre(p)} se quemó por completo!`); }
  if (ef === 385) { p.tipos = p.tipos.filter((t) => t !== T.ELECTRICO); b.t(`¡${b.Nombre(p)} gastó toda su electricidad!`); }
  if (ef === 126 || ef === 408) {
    if (quitarTrampas(b, b.lado(p))) b.t(`¡${b.Nombre(p)} se deshizo de las trampas!`);
    p.v.drenadoras = false; p.v.atrapado = 0;
    if (ef === 126 && p.ps > 0) b.etapas(p, { ve: 1 }, p);
    if (ef === 408 && r.ps > 0) b.ponerEstado(r, 'ven', p, { mostrar: false });
  }
  if (ef === 426) quitarTrampas(b, b.lado(p));
  if (ef === 382 && b.campo.terreno) { b.campo.terreno = null; b.t('¡El terreno desapareció!'); b.ev.push({ e: 'terreno', c: null }); }
  if (ef === 393 && r.ps >= 0) {
    const c = b.lado(r).cond;
    if (n === 'Stone Axe') { if (!c.rocas) { c.rocas = true; b.t('¡Piedras puntiagudas flotan alrededor del rival!'); } }
    else if ((c.puas || 0) < 3) { c.puas = (c.puas || 0) + 1; b.t('¡Púas cubren el suelo del rival!'); }
  }
  if (ef === 138 && r.ps <= 0 && p.ps > 0) b.etapas(p, { at: 3 }, p);
  if (ef === 195 && p.ps > 0) { b.pivotar(p); }
  if (r.ps <= 0) return;
  // los objetos se quitan aunque el golpe sea de Fuerza Bruta
  if (ef === 183 && r.objeto && !b.datos.esCristalZ(r.objeto) && p.ps > 0) {
    b.t(`¡${b.Nombre(p)} le quitó ${b.datos.nombreObj(r.objeto)} ${b.a(r)}!`);
    b.quitarObjeto(r);
  }
  if (ef === 103 && !p.objeto && r.objeto && !b.datos.esCristalZ(r.objeto) && p.ps > 0) {
    b.t(`¡${b.Nombre(p)} robó ${b.datos.nombreObj(r.objeto)} ${b.a(r)}!`);
    p.objeto = r.objeto;
    b.quitarObjeto(r);
  }
  if ((ef === 331 || ef === 332) && b.obj(r).endsWith('Berry')) {
    b.t(ef === 331 ? `¡La ${b.datos.nombreObj(r.objeto)} ${b.de(r)} se quemó!` : `¡${b.Nombre(p)} se comió la ${b.datos.nombreObj(r.objeto)} ${b.de(r)}!`);
    b.quitarObjeto(r);
  }
  if (ef === 210) b.quitarObjeto(p);
  if (ef === 291) { forzarCambio(b, p, r); return; }
  if (ef === 166 && r.estado === 'par') b.curarEstado(r, `¡${b.Nombre(r)} ya no está paralizado!`);
  if (ef === 212 && r.estado === 'dor') b.curarEstado(r, `¡${b.Nombre(r)} se despertó!`);
  if (ef === 314 && r.estado === 'que') b.curarEstado(r, `¡${b.Nombre(r)} ya no está quemado!`);
  if (ef === 290) { for (const s in r.v.etapas) r.v.etapas[s] = 0; b.t(`¡Los cambios de características ${b.de(r)} se eliminaron!`); }
  if ((ef === 307 || ef === 367) && !r.v.sinSalida) { r.v.sinSalida = true; b.t(`¡${b.Nombre(r)} ya no puede escapar!`); }
  if (ef === 42 && !r.v.atrapado) {
    r.v.atrapado = b.obj(p) === 'Grip Claw' ? 7 : b.azar.rango(4, 5);
    r.v.atrapadoPor = uso.nombre;
    b.t(`¡${b.Nombre(r)} quedó atrapado por ${uso.nombre}!`);
  }
  if (ef === 409 && !r.v.salCura) { r.v.salCura = true; b.t(`¡${b.Nombre(r)} está en salazón!`); }
  if (ef === 344) {
    const m = r.movs.find((x) => x.id === r.v.ultimoMov);
    if (m && m.pp) { m.pp = Math.max(0, m.pp - 3); b.t(`¡Los PP de ${b.datos.nombreMov(m.id)} ${b.de(r)} bajaron!`); }
  }
  if (ef === 298 && !b.enSuelo(r)) { r.v.levita = 0; b.t(`¡${b.Nombre(r)} cayó al suelo!`); }
  if (ef === 356) efectoDeEstado(b, p, p, { ...uso, ef: 35 });
  if (ef === 357) efectoDeEstado(b, p, p, { ...uso, ef: 64 });
  if (ef === 358 && !r.v.drenadoras && !b.tieneTipo(r, T.PLANTA)) { r.v.drenadoras = true; b.t(`¡${b.Nombre(r)} fue infectado!`); }
  if (ef === 359) efectoDeEstado(b, p, p, { ...uso, ef: 25 });
  if (ef === 360) efectoDeEstado(b, p, p, { ...uso, ef: 100 });
  // efectos secundarios con probabilidad (Fuerza Bruta, Polvo Escudo y Capa Furtiva los evitan)
  if (hp === 'Sheer Force' && uso.sec > 0) return;
  if (b.habDef(r, p) === 'Shield Dust' || b.obj(r) === 'Covert Cloak') return;
  if (r.v.sustituto > 0 && !(uso.banderas & 0x1000)) return;
  const prob = Math.min(100, uso.sec * (hp === 'Serene Grace' ? 2 : 1));
  const sale = () => uso.sec > 0 && b.azar.prob(prob);
  if (SEC_ESTADO[ef] && sale()) b.ponerEstado(r, SEC_ESTADO[ef], p, { mostrar: false });
  if (SEC_RIVAL[ef] && sale()) b.etapas(r, SEC_RIVAL[ef], p);
  if (SEC_PROPIO[ef] && sale() && p.ps > 0) b.etapas(p, SEC_PROPIO[ef], p);
  if (RETROCESO[ef] !== undefined && sale() && !r.dmax && b.habDef(r, p) !== 'Inner Focus') r.v.retroceso = true;
  if (CONFUNDE.has(ef) && sale()) b.confundir(r, p);
  if (ef === 36 && sale()) b.ponerEstado(r, b.azar.elegir(['par', 'que', 'con']), p, { mostrar: false });
  if (ef === 394 && sale()) b.ponerEstado(r, b.azar.elegir(['par', 'ven', 'dor']), p, { mostrar: false });
  if ((ef === 281 || ef === 282) && ESTADO_POR_ARG[uso.ar] && sale()) b.ponerEstado(r, ESTADO_POR_ARG[uso.ar], p, { mostrar: false });
  if (ef === 282 && b.azar.prob(10 * (hp === 'Serene Grace' ? 2 : 1)) && !r.dmax) r.v.retroceso = true;
  if (ef === 399) {
    if (b.azar.prob(50)) b.etapas(r, { df: -1 }, p);
    if (b.azar.prob(30) && !r.dmax) r.v.retroceso = true;
  }
  if (ef === 147 && sale()) b.ponerEstado(r, 'par', p, { mostrar: false });
  if (ef === 74 && uso.sec && sale()) {
    if (n === 'Sky Attack' && !r.dmax) r.v.retroceso = true;
    if (n === 'Freeze Shock') b.ponerEstado(r, 'par', p, { mostrar: false });
    if (n === 'Ice Burn') b.ponerEstado(r, 'que', p, { mostrar: false });
  }
  if (ef === 150 && n === 'Bounce' && sale()) b.ponerEstado(r, 'par', p, { mostrar: false });
}

// Efectos de los Maximovimientos y Gigamax
export function efectoMax(b, p, uso) {
  const r = b.rival(p);
  const vivo = r && r.ps > 0;
  const g = uso.gmax;
  if (g !== null && g !== undefined) {
    const lr = r ? b.lado(r) : null;
    switch (g) {
      case 19: case 20: case 21: case 39:
        if (lr) lr.cond.gmax = { tipo: { 19: T.PLANTA, 20: T.FUEGO, 21: T.AGUA, 39: T.ROCA }[g], turnos: 4, nombre: uso.nombre };
        b.t(`¡El equipo rival sufrirá ${uso.nombre} durante unos turnos!`);
        return;
      case 22: if (vivo) b.ponerEstado(r, b.azar.elegir(['ven', 'par', 'dor']), p, { mostrar: false }); return;
      case 23: if (vivo) b.ponerEstado(r, 'par', p, { mostrar: false }); return;
      case 24: case 45: if (vivo) b.confundir(r, p); return;
      case 25: p.v.critico += 1; b.t(`¡${b.Nombre(p)} se está concentrando!`); return;
      case 26: if (vivo) r.v.sinSalida = true; return;
      case 27: if (vivo) b.etapas(r, { ve: -2 }, p); return;
      case 28: b.lado(p).cond.veloAurora = 5; b.t('¡Velo Aurora protege al equipo!'); return;
      case 31: if (vivo) b.ponerEstado(r, 'ven', p, { mostrar: false }); return;
      case 36: if (lr) { lr.cond.reflejo = 0; lr.cond.pantallaLuz = 0; lr.cond.veloAurora = 0; quitarTrampas(b, lr); quitarTrampas(b, b.lado(p)); } return;
      case 37: if (!b.campo.gravedad) { b.campo.gravedad = 5; b.t('¡La gravedad se intensificó!'); } return;
      case 38: case 48: if (lr && !lr.cond.rocas) { lr.cond.rocas = true; b.t('¡Piedras puntiagudas flotan alrededor del rival!'); } return;
      case 40: if (vivo) b.etapas(r, { ev: -1 }, p); return;
      case 41: for (const x of b.lado(p).equipo) x.estado = null; b.t('¡El equipo se curó!'); return;
      case 42: case 44:
        if (vivo && !r.v.atrapado) { r.v.atrapado = b.azar.rango(4, 5); r.v.atrapadoPor = uso.nombre; b.t(`¡${b.Nombre(r)} quedó atrapado!`); }
        return;
      case 43: if (vivo) b.ponerEstado(r, b.azar.elegir(['ven', 'par']), p, { mostrar: false }); return;
      case 46: if (vivo && b.azar.prob(50) && !r.estado) r.v.bostezo = 2; return;
      case 47: b.curar(p, p.stats.ps / 6, null); return;
      case 49: {
        const m = vivo && r.movs.find((x) => x.id === r.v.ultimoMov);
        if (m) m.pp = Math.max(0, m.pp - 2);
        return;
      }
      default: return;
    }
  }
  switch (uso.tipo) {
    case T.NORMAL: if (vivo) b.etapas(r, { ve: -1 }, p); break;
    case T.LUCHA: b.etapas(p, { at: 1 }, p); break;
    case T.VOLADOR: b.etapas(p, { ve: 1 }, p); break;
    case T.VENENO: b.etapas(p, { ae: 1 }, p); break;
    case T.TIERRA: b.etapas(p, { de: 1 }, p); break;
    case T.ROCA: b.ponerClima('arena', p, undefined, true); break;
    case T.BICHO: if (vivo) b.etapas(r, { ae: -1 }, p); break;
    case T.FANTASMA: if (vivo) b.etapas(r, { df: -1 }, p); break;
    case T.ACERO: b.etapas(p, { df: 1 }, p); break;
    case T.FUEGO: b.ponerClima('sol', p, undefined, true); break;
    case T.AGUA: b.ponerClima('lluvia', p, undefined, true); break;
    case T.PLANTA: b.ponerTerreno('hierba', p); break;
    case T.ELECTRICO: b.ponerTerreno('electrico', p); break;
    case T.PSIQUICO: b.ponerTerreno('psiquico', p); break;
    case T.HIELO: b.ponerClima('granizo', p, undefined, true); break;
    case T.DRAGON: if (vivo) b.etapas(r, { at: -1 }, p); break;
    case T.SINIESTRO: if (vivo) b.etapas(r, { de: -1 }, p); break;
    case T.HADA: b.ponerTerreno('niebla', p); break;
    default:
  }
}

export { OBJETIVO };
