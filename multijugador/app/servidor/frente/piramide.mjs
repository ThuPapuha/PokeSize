// La PIRÁMIDE BATALLA: siete pisos a oscuras, sin que nadie te cure y sin objetos puestos. Cada piso se arma con dieciséis de los
// cuadros de la ROM (datos/frente.json `piramide`, herramientas/piramide.mjs); en uno está la baldosa que te sube. Por ahí hay
// entrenadores que te ven al pasar, POKéMON salvajes (los de cada desafío, con lo suyo) y objetos para la BOLSA PIRÁMIDE, que
// también se usa en los combates. Con cada victoria ves un poco más lejos, y quien pierde te da una pista. Arriba, si te toca, VALENTE.
// Si llegas a la cima, lo que quede en la BOLSA te espera para el siguiente desafío; si pierdes, se pierde.
import { MEDICINAS, efectoMedicina } from '../combate/objetos.mjs';
import { ppMaximos } from '../../publico/movimientos.js';
import { celda } from '../../publico/reglas.js';
import { Laberinto, HUECO } from './laberinto.mjs';

const PISO = '26.26', CIMA = '26.27', JEFE = [17, 9]; // al llegar aquí te habla
const LADO = 8, POR_LADO = 4, CUADROS = 16, HUECOS_GENTE = 8;
const LUZ = 44, LUZ_MAX = 128, LUZ_GENTE = 14, LUZ_SALVAJE = 5; // cuánto ves (pixeles)
const SALE_SALVAJE = 7, PESOS = [22, 18, 16, 14, 10, 8, 7, 5]; // % por paso, y cuál de los ocho
const GIRAN = 3; // cada cuántos pasos se voltea alguien
export const BOLSA_MAX = 10, POR_OBJETO = 99;
const EMPIEZA = ['Hyper Potion', 'Ether'];
const PP = { Ether: [10, false], 'Max Ether': [99, false], Elixir: [10, true], 'Max Elixir': [99, true] }; // cuántos PP, y si a todos los movimientos
const CENIZA = 'Sacred Ash', SOBRA = 'Full Heal'; // lo que aquí no se puede usar (los de subir una característica) sale como SOBRA
const SOSTENER = /Berry$|^(Bright Powder|Shell Bell|Leftovers|Choice Band|Scope Lens|Focus Band|Quick Claw|King.s Rock|White Herb|Focus Sash|Life Orb)$/;

export class Piramide extends Laberinto {
  get d() { return this.frente.d.piramide; }
  get t() { return this.frente.d.textos.piramide; }

  empezar(j, p) {
    p.bolsa = new Map(this.frente.de(j).bolsa);
    if (!p.bolsa.size) for (const en of EMPIEZA) p.bolsa.set(this.datos.idObj(en), 1);
    p.equipo = p.equipo.map(({ objeto, ...s }) => ({ ...s, objeto: 0 }));
    p.pasos = 0;
    this.llegar(j, p);
    this.decir(j, [this.t.bolsa, this.t.baldosa, 'Con A, si no hay nadie enfrente, abres la BOLSA PIRÁMIDE.']);
  }

  // Un piso nuevo
  llegar(j, p) {
    Object.assign(p, { piso: this.nuevo(p), fase: 'libre', rival: null, contra: -1 });
    this.frente.llevar(j, PISO, [...p.piso.entra, 1]);
    const m = this.juego.mapaDe(j);
    j.elev = celda(m, j.x, j.y) & 15;
    this.partidas.enviar(j);
  }

  nuevo(p) {
    const { d, rivales: r } = this, suerte = (l) => { const c = r.n(100); return l.find(([tope]) => c < tope)?.[1] ?? l.at(-1)[1]; };
    const [cosas, gente, dondeCosas, dondeGente, posibles] = d.plantillas[suerte(d.pisos[p.n])], cuadros = Array.from({ length: CUADROS }, () => r.uno(posibles));
    const sale = r.n(CUADROS), otro = r.n(CUADROS), entra = otro === sale ? (otro + 1) % CUADROS : otro;
    const en = (q, [x, y]) => [q % POR_LADO * LADO + x, Math.floor(q / POR_LADO) * LADO + y], libres = { gente: new Set(), cosas: new Set() };
    // en qué cuadros puede salir: en todos, o en los de junto a la entrada o a la salida (y también en ella, si se dice)
    const junto = (q) => [q % 4 > 0 && q - 1, q % 4 < 3 && q + 1, q > 3 && q - 4, q < 12 && q + 4].filter(Number.isInteger);
    const donde = (k) => r.mezcla([Array.from({ length: CUADROS }, (_, i) => i), [entra, ...junto(entra)], [sale, ...junto(sale)], junto(entra), junto(sale)][k]);
    const poner = (que, cuantos, k) => {
      const l = [], van = donde(k);
      for (let i = 0; l.length < cuantos && i < 200; i++) {
        const q = van[i % van.length], quedan = d.cuadros[cuadros[q]][que].map((_, n) => n).filter((n) => !libres[que].has(`${q}-${n}`));
        if (!quedan.length) continue;
        const n = r.uno(quedan);
        libres[que].add(`${q}-${n}`);
        l.push([...en(q, d.cuadros[cuadros[q]][que][n]), ...d.cuadros[cuadros[q]][que][n].slice(2)]);
      }
      return l;
    };
    const desafio = this.frente.desafio(p), objetos = d.objetos[p.libre ? 'libre' : '50'][Math.min(desafio, d.salvajes.length - 1)];
    return {
      cuadros: cuadros.map((c, q) => [c, ...en(q, [0, 0])]), sale: en(sale, d.cuadros[cuadros[sale]].sale), entra: en(entra, d.cuadros[cuadros[entra]].sale),
      gente: poner('gente', Math.min(gente, HUECOS_GENTE), dondeGente).map(([x, y, mira, vista]) => {
        const rival = r.nuevo({ desafio, i: p.n, nivel: p.nivel, vistos: p.vistos });
        p.vistos = [...p.vistos, rival.id].slice(-60);
        return { x, y, mira, dir: r.uno(mira), vista, fuera: false, rival };
      }),
      cosas: poner('cosas', Math.min(cosas, HUECOS_GENTE), dondeCosas).map(([x, y]) => ({ x, y, obj: this.vale(objetos[suerte(d.suerte[p.n])]), ya: false })),
      luz: LUZ,
    };
  }

  vale(obj) { const en = this.datos.enObj(obj); return MEDICINAS[en] || PP[en] || en === CENIZA || SOSTENER.test(en ?? '') ? obj : this.datos.idObj(SOBRA); }

  // ------------------------------------------------------------ lo que ves

  ver(j, p, mapa, r) {
    if (mapa !== PISO || !p.piso) return;
    const { cuadros, sale: [x, y], luz } = p.piso, m = this.juego.mapas.get(PISO), [pieza, c] = m.acertijo.salida;
    r.extra = { cuadros };
    r.parches = [[y * m.ancho + x, pieza, c]];
    r.oscuro = luz;
  }

  gente(p, mapa) {
    if (mapa === CIMA) return [p.fase !== 'libre' && p.jefe ? { s: p.jefe.s } : null, {}];
    if (!p.piso) return [];
    const { gente, cosas } = p.piso, r = Array(2 * HUECOS_GENTE).fill(null);
    for (const [k, g] of gente.entries()) r[k] = { x: g.x, y: g.y, dir: g.dir, s: g.rival.s };
    for (const [k, c] of cosas.entries()) if (!c.ya) r[HUECOS_GENTE + k] = { x: c.x, y: c.y, dir: 1, s: this.frente.d.bola };
    return r;
  }

  estado(p) { return p.equipo.map((s) => this.frente.comoVa(s)); }

  // ------------------------------------------------------------ caminar

  alPisar(j, p) {
    if (j.mapa === CIMA) return p.fase === 'cima' && p.jefe && j.x === JEFE[0] && j.y <= JEFE[1] ? this.hablaJefe(j, p) : false;
    if (j.mapa !== PISO || p.fase !== 'libre') return false;
    const { piso } = p, r = this.rivales;
    if (j.x === piso.sale[0] && j.y === piso.sale[1]) return this.sube(j, p);
    if (++p.pasos % GIRAN === 0) {
      const g = r.uno(piso.gente.filter((q) => !q.fuera && q.mira.length > 1));
      if (g) { g.dir = g.mira[(g.mira.indexOf(g.dir) + 1) % g.mira.length]; this.juego.acertijos.refrescar(j); }
    }
    const ve = this.quienVe(j, piso.gente);
    if (ve) return this.reta(j, p, ve[0], piso.gente[ve[0]], ve[1]);
    if (r.azar() * 100 >= SALE_SALVAJE) return false;
    const lista = this.d.salvajes[Math.min(this.frente.desafio(p), this.d.salvajes.length - 1)], nivel = ([, n]) => Math.max(5, p.nivel - 50 + n);
    this.juego.peleas.empezarSalvaje(j, { tasa: 20, ranuras: lista.map((s) => [nivel(s), nivel(s), s[0]]), pesos: PESOS }, { movimientos: new Map(lista.map((s) => [s[0], s[2]])) });
    return Boolean(j.pelea);
  }

  // La baldosa: al piso de arriba, o a la cima
  sube(j, p) {
    p.n++;
    this.frente.sumarRacha(j, p);
    if (p.n < p.total) { this.llegar(j, p); return true; }
    const as = this.frente.tocaAs(j, p);
    Object.assign(p, { fase: 'cima', rival: null, jefe: as ? this.rivales.as('piramide', as, p.nivel) : null });
    this.frente.llevar(j, CIMA);
    this.pedir(j, p);
    return true;
  }

  pedir(j, p) {
    this.refrescar(j);
    if (p.fase === 'cima') return p.jefe ? this.decir(j, [this.t.segundo]) : this.esperar(j, p, [this.t.cima, this.t.conquista]);
    if (p.fase === 'jefe') return this.hablaJefe(j, p);
    if (p.fase === 'sala') return this.reta(j, p, p.contra, p.piso.gente[p.contra]);
    return undefined;
  }

  hablaJefe(j, p) {
    const t = this.t[p.jefe.as];
    Object.assign(p, { fase: 'jefe', rival: p.jefe });
    this.esperar(j, p, [t.antes, t.reto]);
    return true;
  }

  contesta(j, p, m) {
    if (p.fase === 'sala' || p.fase === 'jefe') this.acepta(j, p);
    else if (p.fase === 'cima' && !p.jefe) this.frente.acabar(j, p, true, []);
    else if (m.opcion === 1) this.abrir(j, p);
    else if (m.opcion === 2) this.frente.retirarse(j, p);
    return true;
  }

  trasPelea(j, p, b, lado, gano) {
    p.equipo = b.equipoFinal(lado);
    if (b.lados[1 - lado].salvaje) {
      if (!this.frente.puedePelear(p)) { this.frente.acabar(j, p, false, []); return; }
      if (gano) this.masLuz(p, LUZ_SALVAJE);
      this.refrescar(j);
      return;
    }
    if (!gano) { this.frente.acabar(j, p, false, []); return; }
    if (p.fase === 'jefe') { this.frente.acabar(j, p, true, this.frente.simbolo(j, p, p.jefe), false, true); return; }
    const g = p.piso.gente[p.contra];
    Object.assign(p, { fase: 'libre', rival: null });
    g.fuera = true;
    g.pista = this.pista(j, p);
    this.masLuz(p, LUZ_GENTE);
    this.refrescar(j);
    this.decir(j, [`${g.rival.nombre}: ${this.rivales.lamento()}`, `${g.rival.nombre}: ${g.pista}`]);
  }

  masLuz(p, n) { p.piso.luz = Math.min(LUZ_MAX, p.piso.luz + n); }

  // Lo que sabe quien perdió: por dónde se sale, cuántos objetos quedan o cuánta gente
  pista(j, p) {
    const { sale: [x, y], cosas, gente } = p.piso, dx = x - j.x, dy = y - j.y, quedan = cosas.filter((c) => !c.ya).length, faltan = gente.filter((g) => !g.fuera).length;
    const hacia = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'al este' : 'al oeste') : dy > 0 ? 'al sur' : 'al norte';
    return this.rivales.uno([
      `La baldosa para subir está ${hacia} de aquí.`, `Yo que tú iría ${hacia}.`,
      quedan ? `En este piso ${quedan === 1 ? 'queda un objeto' : `quedan ${quedan} objetos`} por recoger.` : 'Aquí ya no queda ningún objeto.',
      faltan ? `Todavía ${faltan === 1 ? 'hay alguien más esperándote' : `hay ${faltan} ENTRENADORES más esperándote`} en este piso.` : '¡Ya le ganaste a todo el mundo en este piso!',
    ]);
  }

  alHablar(j, p, i) {
    if (p.fase === 'sala' || p.fase === 'jefe') { this.pedir(j, p); return true; }
    if (j.mapa === CIMA) {
      if (i === HUECO && p.jefe) return this.hablaJefe(j, p);
      if (p.jefe) this.decir(j, [this.t.animo]); else this.pedir(j, p);
      return true;
    }
    const k = i - HUECO, g = p.piso?.gente[k], c = p.piso?.cosas[k - HUECOS_GENTE];
    if (g) { if (g.fuera) this.decir(j, [`${g.rival.nombre}: ${g.pista}`]); else this.reta(j, p, k, g); return true; }
    if (!c || c.ya) return false;
    const n = p.bolsa.get(c.obj) ?? 0, nombre = this.datos.nombreObj(c.obj);
    if (n >= POR_OBJETO || (!n && p.bolsa.size >= BOLSA_MAX)) { this.decir(j, [`¡Es ${nombre}! Pero tu BOLSA PIRÁMIDE está llena.`]); return true; }
    c.ya = true;
    p.bolsa.set(c.obj, n + 1);
    this.refrescar(j);
    this.decir(j, [`¡${j.nombre} encontró ${nombre}!`, `${nombre}: a la BOLSA PIRÁMIDE.`], { fan: [0, 370] });
    return true;
  }

  alBuscar(j, p) {
    if (p.fase !== 'libre' && !(p.fase === 'cima' && p.jefe)) { this.pedir(j, p); return true; }
    this.esperar(j, p, ['¿Qué quieres hacer?'], { opciones: ['SEGUIR', 'BOLSA PIRÁMIDE', 'RETIRARME'] });
    return true;
  }

  alReanudar(j, p) {
    if (p.fase === 'perdida') { this.frente.acabar(j, p, false, []); return; }
    if (p.fase !== 'cima') j.elev = celda(this.juego.mapaDe(j), j.x, j.y) & 15;
    this.pedir(j, p);
  }

  // ------------------------------------------------------------ la BOLSA PIRÁMIDE

  abrir(j, p, nota = '', mal = false) {
    const objetos = [...p.bolsa.keys()], vacia = !objetos.length;
    this.frente.elegir(j, { fase: 'bolsa', objetos }, {
      titulo: 'BOLSA PIRÁMIDE', texto: ['Lo que cura se usa; lo demás se le da a un POKéMON para que lo lleve. También puedes usarla en los combates.'], ok: 'Usar', no: 'Cerrar', ...(nota ? { nota, mal } : {}),
      grupos: [
        { titulo: vacia ? 'La BOLSA está vacía' : '¿Qué?', elige: vacia ? 0 : 1, lista: objetos.map((o) => ({ obj: o, n: this.datos.nombreObj(o), det: `x${p.bolsa.get(o)}` })) },
        { titulo: '¿A quién?', elige: vacia ? 0 : 1, lista: p.equipo.map((s) => ({ ...this.frente.tarjeta(s), det: this.frente.comoVa(s, false) })) },
      ],
    });
  }

  usar(j, p, q, elige) {
    if (!elige || !q.objetos.length) return;
    const obj = q.objetos[elige[0][0]], i = elige[1][0], n = p.bolsa.get(obj) ?? 0;
    if (!n) { this.abrir(j, p, 'Ya no te queda.', true); return; }
    const r = this.efecto(p, obj, i);
    if (!r) { this.abrir(j, p, 'No tendría ningún efecto.', true); return; }
    if (n > 1) p.bolsa.set(obj, n - 1); else p.bolsa.delete(obj);
    if (r.quita) p.bolsa.set(r.quita, (p.bolsa.get(r.quita) ?? 0) + 1);
    p.equipo = r.equipo;
    this.partidas.enviar(j);
    this.abrir(j, p, r.texto);
  }

  // { equipo, texto, quita? (el objeto que llevaba) } o null si no haría nada
  efecto(p, obj, i) {
    const s = p.equipo[i], en = this.datos.enObj(obj), nombre = s.mote || this.datos.nombreEspecie(s.especie), con = (x) => p.equipo.map((q, k) => (k === i ? x : q));
    const max = this.frente.psMaximos(s), ps = s.ps ?? max;
    if (MEDICINAS[en]) {
      const r = efectoMedicina(MEDICINAS[en], { ps, max, estado: s.estado ?? null });
      if (!r) return null;
      const { ps: _, estado: __, ...x } = s;
      if (r.ps < max) x.ps = r.ps;
      if (r.estado) x.estado = r.estado;
      return { equipo: con(x), texto: r.ps > ps ? `¡${nombre} recuperó ${r.ps - ps} PS!` : `¡${nombre} ya está bien!` };
    }
    if (en === CENIZA) {
      if (p.equipo.every((q) => q.ps !== 0)) return null;
      return { equipo: p.equipo.map((q) => { if (q.ps !== 0) return q; const { ps: _, estado: __, ...x } = q; return x; }), texto: '¡Todos los tuyos están en pie otra vez!' };
    }
    if (PP[en]) {
      const [mas, todos] = PP[en], tope = (id) => ppMaximos(this.datos.mov(id)), gastados = Object.keys(s.pp ?? {}).map(Number).filter((id) => s.movimientos.includes(id)).sort((a, b) => s.pp[a] / tope(a) - s.pp[b] / tope(b));
      if (!gastados.length || ps <= 0) return null;
      const pp = { ...s.pp };
      for (const id of todos ? gastados : gastados.slice(0, 1)) { pp[id] += mas; if (pp[id] >= tope(id)) delete pp[id]; }
      const { pp: _, ...x } = s;
      return { equipo: con(Object.keys(pp).length ? { ...x, pp } : x), texto: `¡${nombre} recuperó PP!` };
    }
    if (s.objeto === obj || (s.objeto && !p.bolsa.has(s.objeto) && p.bolsa.size >= BOLSA_MAX && (p.bolsa.get(obj) ?? 0) > 1)) return null;
    return { equipo: con({ ...s, objeto: obj }), texto: `${nombre} ahora lleva ${this.datos.nombreObj(obj)}.`, ...(s.objeto ? { quita: s.objeto } : {}) };
  }

  // Terminó el desafío: la BOLSA se guarda para el siguiente, o se pierde
  alAcabar(j, p, gano) { this.frente.de(j).bolsa = gano ? [...p.bolsa] : []; }
}
