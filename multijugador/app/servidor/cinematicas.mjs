// Cuándo toca cada cinemática. Lo que pasa en ellas (quién camina, qué dice) lo sacó herramientas/cinematicas.mjs de la
// ROM a datos/cinematicas.json; el navegador solo las reproduce (publico/cinematica.js) y avisa al terminar. Aquí se
// decide cuál, se cuida que nadie se mueva mientras dura, se dan sus objetos, empieza la pelea de en medio y se sigue
// con lo que venga. Sin ese archivo todo funciona igual, solo con texto.
//
// En historia/<región>.json, un paso puede traer:
//   cine   ["norman"]     las escenas de antes de la pelea (o las del paso, si no hay). "museo#1" es la segunda parte
//   tras   ["museo#2"]    las de después de ganar; si no dice, lo que quede de la última de `cine`
//   sigue  true           al terminar empieza el paso siguiente, si es aquí mismo
// y la lista `escenas` son las que no son de un paso: { id, cine, npc? | actor? | rompe?, desde?, hasta?, siempre?, paga?, grupo? }.
// Las que tienen peleas dentro usan el equipo de la ROM (`peleas` en datos/cinematicas.json) y siguen si ganas.
// Dónde empiezan lo dice la escena: al pisar sus casillas, al entrar al mapa o al hablarle a `npc` (su número en la
// ROM), a `actor`, o al romper una roca de `rompe` ([[x, y], ...]). Las que ya viste quedan en tu historia ("e:<id>" vale como un paso en desde, hasta y fin); las de
// `siempre` son guardias: salen cada vez que pisas ahí hasta que se cumpla `hasta`.
import { Batalla } from './combate/motor.mjs';
import { Azar, puedePelear } from './combate/pokemon.mjs';
import { celda, esAgua, rivalEsBruno, puedePisar } from '../publico/reglas.js';

const esEntero = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
const TOPE_MS = 12 * 60_000; // si el navegador nunca avisa, la escena se suelta
const lista = (v) => (Array.isArray(v) ? v : typeof v === 'string' ? [v] : []).filter((x) => typeof x === 'string');
const separar = (ref) => { const [id, n] = ref.split('#'); return { id, n: n === undefined ? 0 : Number(n) }; };

export class Cinematicas {
  constructor(historia, datos, escenas = []) {
    this.h = historia;
    this.datos = datos?.version === 1 && datos.escenas ? datos.escenas : {};
    this.peleas = datos?.peleas ?? {};
    this.escenas = (Array.isArray(escenas) ? escenas : []).filter((e) => typeof e?.id === 'string' && this.tiene(e.cine ?? e.id))
      .map((e) => ({ ...e, cine: lista(e.cine ?? e.id), mapa: this.datos[separar(lista(e.cine ?? e.id)[0]).id].mapa }));
    this.porId = new Map(this.escenas.map((e) => [e.id, e]));
  }

  tiene(refs) { const l = lista(refs); return l.length > 0 && l.every((r) => this.datos[separar(r).id]); }

  // La primera escena de un paso, si las tiene todas
  dePaso(paso) { return paso && this.tiene(paso.cine) ? this.datos[separar(lista(paso.cine)[0]).id] : null; }

  // Dónde empieza la escena de un paso que no es de hablarle a alguien que ya se ve: [mapa, x, y]
  lugar(j, paso) {
    const d = this.dePaso(paso);
    if (!d || d.tipo === 'npc' || (paso.actor && this.h.sitios.actores?.[paso.actor] && this.h.visible(j, paso.actor))) return null;
    const c = Object.keys(d.claves).map((k) => k.split('|')[0].split(',').map(Number)).find((k) => k.length === 2 && k.every(Number.isInteger));
    return c ? [d.mapa, ...c] : null;
  }

  activa(j) { return Boolean(j.cine && j.cine.mapa === j.mapa && j.cine.hasta > Date.now()); }

  vista(j, id) { return j.historia?.escenas?.has(id) === true; }

  toca(j, e) {
    const h = this.h;
    return (e.siempre || !(this.vista(j, e.id) || (e.grupo && this.vista(j, e.grupo)))) && (!e.desde || h.hecho(j, e.desde)) && !(e.hasta && h.hecho(j, e.hasta));
  }

  // Lo que empieza al pisar (x, y) en su mapa: { paso } | { escena } | null
  en(j, x, y) {
    const clave = `${x},${y}`, vale = (d) => d?.tipo === 'cas' && d.mapa === j.mapa && d.claves[clave] !== undefined;
    const paso = this.h.actuales(j).find((p) => vale(this.dePaso(p)));
    if (paso) return { paso };
    const escena = this.escenas.find((e) => e.mapa === j.mapa && vale(this.datos[separar(e.cine[0]).id]) && this.toca(j, e));
    return escena ? { escena } : null;
  }

  libre(j) {
    return this.h.activa(j) && !j.cineViaje && !j.pelea && !j.trato && !this.activa(j) && j.escena?.mapa !== j.mapa && !(j.historiaEspera?.hasta > Date.now());
  }

  alPisar(j) {
    if (!this.libre(j)) return false;
    const q = this.en(j, j.x, j.y);
    if (!q) return false;
    if (q.paso) { this.h.empezarPaso(j, q.paso); return true; }
    return this.empezarEscena(j, q.escena);
  }

  // Al entrar a un mapa (o al conectarte): las que empiezan solas
  alLlegar(j) {
    if (!this.libre(j)) return false;
    const vale = (d) => d?.tipo === 'mapa' && d.mapa === j.mapa;
    const paso = this.h.actuales(j).find((p) => vale(this.dePaso(p)));
    if (paso) { this.h.empezarPaso(j, paso); return true; }
    const e = this.escenas.find((x) => {
      const d = this.datos[separar(x.cine[0]).id];
      return vale(d) && !x.liga && this.toca(j, x) && (x.entrar === true || d.claves[`${j.x},${j.y}`] !== undefined);
    });
    return e ? this.empezarEscena(j, e) : false;
  }

  // Le hablaste a un NPC del mapa (n) que tiene una escena pendiente
  alHablar(j, n) {
    if (!this.libre(j)) return false;
    const e = this.escenas.find((x) => x.mapa === j.mapa && this.toca(j, x)
      && ((x.actor && x.actor === n.actor) || (Number.isInteger(x.npc) && x.npc === n.i && (!n.actor || n.actor.startsWith('propio-')))));
    return e ? this.empezarEscena(j, e) : false;
  }

  // Rompiste con una MO la roca (x, y) de tu mapa
  alRomper(j, x, y) {
    if (!this.libre(j)) return false;
    const e = this.escenas.find((k) => k.mapa === j.mapa && Array.isArray(k.rompe) && k.rompe.some(([a, b]) => a === x && b === y) && this.toca(j, k));
    return e ? this.empezarEscena(j, e) : false;
  }

  empezarEscena(j, e) {
    // con una pelea adentro hace falta poder pelear
    if (this.datos[separar(e.cine[0]).id].guiones.some((g) => g.some((p) => p.pelea || p.salvaje)) && !(j.equipo?.length && puedePelear(j.equipo))) return false;
    return this.lanzar(j, e.cine, { escena: e.id });
  }

  // El principio de un paso con escenas. false: no tiene (que siga con su texto).
  empezarPaso(j, paso) {
    if (!this.dePaso(paso)) return false;
    return this.lanzar(j, lista(paso.cine), { paso: paso.id });
  }

  // Los transportes del proyecto con cinemática (`viajesCine` en la historia: clave -> escenas): zarpa la barca, sube el
  // teleférico... La última parte termina en el otro mapa.
  conViaje(j, clave) {
    const refs = lista(this.h.region?.viajesCine?.[clave]);
    return this.h.activa(j) && this.tiene(refs) && this.datos[separar(refs[0]).id].mapa === j.mapa;
  }

  viajar(j, clave, destino) {
    return this.conViaje(j, clave) && this.lanzar(j, lista(this.h.region.viajesCine[clave]), { viaje: destino });
  }

  // Le ganaste al campeón: { mapa, x, y, dir, liga } de donde empieza lo que sigue (la escena de `liga: true`: llega tu
  // rival, y al SALÓN DE LA FAMA)
  trasLiga(j) {
    const e = this.h.activa(j) ? this.escenas.find((x) => x.liga === true) : null, d = e && this.datos[separar(e.cine[0]).id];
    const p = d?.guiones[0]?.[separar(e.cine[0]).n];
    return p ? { mapa: d.mapa, x: p.inicio[0], y: p.inicio[1], dir: p.inicio[2], liga: true } : null;
  }

  deLiga(j) {
    const v = this.trasLiga(j);
    if (!v) return false;
    if (v.mapa !== j.mapa) {
      j.cineViaje = true;
      this.h.juego.teletransportar(j, v.mapa, v.x, v.y, v.dir);
      j.cineViaje = false;
    }
    return this.empezarEscena(j, this.escenas.find((x) => x.liga === true));
  }

  // Lo de después de ganar la pelea de un paso. false: no hay.
  trasPelea(j, paso) {
    const cine = lista(paso.cine), ultima = cine.length ? separar(cine.at(-1)) : null;
    let refs = lista(paso.tras);
    if (!Array.isArray(paso.tras) && ultima && this.datos[ultima.id]?.guiones[0]?.[ultima.n + 1]) refs = [`${ultima.id}#${ultima.n + 1}`];
    return refs.length && this.tiene(refs) ? this.lanzar(j, refs, { tras: paso.id }) : false;
  }

  // ------------------------------------------------------------ mandar una parte

  // Qué variante toca: por dónde estás parado, hacia dónde miras y si eres chico o chica
  variante(j, id, n) {
    const d = this.datos[id];
    if (n > 0 && Number.isInteger(j.variantes?.[id]) && d.guiones[j.variantes[id]]) return j.variantes[id];
    const chica = rivalEsBruno(j.personaje), claves = [`${j.x},${j.y}`, `d${j.dir}`, Object.keys(d.claves).find((k) => !k.includes('|'))];
    for (const c of claves) {
      const k = (chica ? d.claves[`${c}|1`] : undefined) ?? d.claves[c];
      if (k !== undefined) return k;
    }
    return 0;
  }

  lanzar(j, refs, luego) {
    const [ref, ...cola] = refs, { id, n } = separar(ref), d = this.datos[id];
    if (!d || d.mapa !== j.mapa) return false;
    const k = this.variante(j, id, n), partes = d.guiones[k], p = partes[n];
    if (!p) return false;
    (j.variantes ??= {})[id] = k;
    j.cine = { id, k, n, cola, mapa: j.mapa, hasta: Date.now() + TOPE_MS, ...luego };
    j.historiaEspera = null;
    const paso = this.h.pasos.get(luego.paso ?? luego.tras);
    const previo = luego.paso && n === 0 && Array.isArray(paso?.previo) ? paso.previo.map((t) => ['t', t]) : [];
    this.h.juego.enviar(j, {
      t: 'cinematica', id: `${id}#${n}`, ops: [...previo, ...p.ops], actores: p.actores, inicio: d.aqui ? [j.x, j.y, j.dir] : p.inicio,
      ocultar: this.dobles(j, partes, paso?.actor, this.porId.get(luego.escena)),
      // al terminar se queda todo como está: viene una pelea, otra parte o el viaje a otro mapa
      sigue: Boolean(p.pelea || p.salvaje || p.demo || p.viaje || cola.length || (luego.paso && (paso?.pelea || paso?.encuentro))),
    });
    return true;
  }

  // Los NPC del mapa que son los mismos que salen en la escena (se esconden mientras dura)
  dobles(j, partes, actor, escena) {
    const salen = new Set(partes.flatMap((p) => Object.keys(p.actores).map(Number)));
    const lugares = new Set(partes.flatMap((p) => Object.values(p.actores).filter((a) => a[4]).map(([, x, y]) => `${x},${y}`)));
    const r = [];
    for (const [i, s] of this.h.juego.npcs.de(this.h.juego.mapaDe(j)).entries()) {
      if (!s?.n) continue;
      const a = s.n.actor ? this.h.actores[s.n.actor] : null;
      if (s.n.actor && !this.h.visible(j, s.n.actor)) continue;
      const suyo = s.n.actor ? a?.eventoRom ?? Number(/^evento-\d+-\d+-(\d+)$/.exec(s.n.actor)?.[1] ?? NaN) : s.n.i;
      if (a?.pk && !salen.has(suyo)) continue; // los POKéMON que solo están ahí se siguen viendo
      if (salen.has(suyo) || lugares.has(`${s.x},${s.y}`) || (s.n.actor && (s.n.actor === actor || s.n.actor === escena?.actor))) r.push(i);
    }
    return r;
  }

  // ------------------------------------------------------------ lo que sigue

  // El navegador terminó de reproducirla
  fin(j, no = false) {
    const c = j.cine;
    if (!c || c.mapa !== j.mapa || j.pelea || !this.h.activa(j)) return;
    j.cine = null;
    if (c.hasta < Date.now()) { this.soltar(j); return this.h.juego.corregir(j); }
    const h = this.h, juego = h.juego, partes = this.datos[c.id].guiones[c.k], p = partes[c.n];
    const paso = h.pasos.get(c.paso ?? c.tras), escena = this.porId.get(c.escena);
    if (c.paso && !h.actuales(j).includes(paso)) { this.soltar(j); return juego.corregir(j); }
    if (no && escena && p.ops.some((o) => o[0] === 't' && o[2] === 2)) { this.soltar(j); return juego.corregir(j); } // dijiste que no
    this.regalar(j, p, paso ?? escena);
    if (!this.datos[c.id].aqui) this.quedar(j, p.fin);
    const seguir = (refs) => refs.length > 0 && this.lanzar(j, refs, { paso: c.paso, tras: c.tras, escena: c.escena, viaje: c.viaje });
    if (p.demo) { this.demostrar(j); if (seguir([`${c.id}#${c.n + 1}`, ...c.cola])) return undefined; }
    if (escena && (p.pelea || p.salvaje) && !(escena.siempre && !p.pelea && !p.salvaje)) return this.pelear(j, c, escena, p);
    if (c.paso && !c.cola.length && (paso.pelea || paso.encuentro || paso.jefe)) {
      j.historiaEspera = { tipo: 'pelea', paso: paso.id, mapa: j.mapa, hasta: Date.now() + 5000 };
      return h.seguir(j, {});
    }
    // se cumple antes de llegar al otro mapa: allá ya cuenta
    const acaba = !c.cola.length;
    if (acaba && c.paso) h.completar(j, paso);
    if (acaba && escena && !escena.siempre) this.verla(j, escena);
    // a dónde te lleva: la parte misma, la escena suelta (`va`) o el transporte, si la última no te dejó ya allá
    const v = c.viaje && c.viaje.mapa !== j.mapa ? c.viaje : null;
    const va = p.viaje ?? (acaba ? escena?.va ?? (v && [v.mapa, v.x, v.y, v.dir]) : null);
    if (va) {
      const [mapa, x, y, dir] = va, m = juego.mapas.get(mapa);
      if (m && celda(m, x, y) !== null) {
        if (!acaba) j.cineViaje = true; // la que sigue empieza aquí mismo, no la que tocaría al entrar
        juego.teletransportar(j, mapa, x, y, dir ?? this.haciaDentro(m, x, y, p.fin[2]));
        j.cineViaje = false;
      }
    }
    if (!acaba) { if (!seguir(c.cola)) this.soltar(j); return undefined; }
    const siguiente = (paso ?? escena)?.sigue === true ? h.actuales(j)[0] : null;
    if (siguiente && !this.activa(j)) {
      if ((p.salvaje || p.pelea) && !this.dePaso(siguiente) && (siguiente.pelea || siguiente.encuentro)) { // la escena ya lo dijo todo
        j.historiaEspera = { tipo: 'pelea', paso: siguiente.id, mapa: j.mapa, hasta: Date.now() + 5000 };
        return h.seguir(j, {});
      }
      return h.empezarPaso(j, siguiente);
    }
    if (!va && !this.activa(j)) { this.soltar(j); this.alPisar(j); }
    return undefined;
  }

  // Una escena suelta queda vista
  verla(j, e) {
    const h = this.h;
    j.historia.escenas.add(e.id);
    if (e.grupo) j.historia.escenas.add(e.grupo); // la misma en varios mapas (el Team Rocket, DIALGA): con una basta
    if (esEntero(e.paga, 1, 999999)) h.juego.mochila?.cobrar(j, e.paga); // la entrada del MUSEO
    h.guardar(j);
    h.enviarEstado(j, false);
  }

  // La pelea de en medio de una escena suelta: con el equipo que ese entrenador lleva en la ROM, o el POKéMON fijo
  pelear(j, c, escena, p) {
    const h = this.h, juego = h.juego;
    j.cineTras = { id: c.id, n: c.n + 1, cola: c.cola, escena: escena.id };
    if (p.salvaje) h.empezarEncuentro(j, { id: `e:${escena.id}`, encuentro: { especie: p.salvaje[0], nivel: p.salvaje[1] } });
    else {
      const t = this.peleas[p.pelea], sets = t ? h.setsDeRom(t.equipo) : [];
      if (sets.length) juego.peleas.empezarEntrenador(j, { nombre: t.nombre, foto: t.foto, sets, trucos: {}, estilo: 'entrenador' }, `e:${escena.id}`, { npc: { s: this.rival(p), foto: t.foto } });
    }
    if (!j.pelea) { j.cineTras = null; this.soltar(j); juego.corregir(j); }
  }

  // El personaje con el que peleas: el último que se movió o habló en esa parte (para su dibujo)
  rival(p) {
    const id = p.ops.findLast((o) => o[0] === 'm' && o[1] !== 255)?.[1] ?? Object.keys(p.actores)[0], s = p.actores[id]?.[0];
    return Number.isInteger(s) && s >= 0 ? s : 0;
  }

  // Terminó la pelea de una escena suelta: si ganaste (o atrapaste al POKéMON fijo) sigue lo que falta
  alTerminarPelea(j, pelea, lado, callar) {
    const t = j.cineTras, escena = this.porId.get(pelea.historia.slice(2)), b = pelea.b;
    j.cineTras = null;
    if (!t || !escena || t.escena !== escena.id || !this.h.activa(j)) { this.soltar(j); return null; }
    if (b.ganador !== lado || !['debilitados', 'captura'].includes(b.resultado)) {
      this.soltar(j);
      if (b.resultado === 'huida' && !callar) this.h.legendarios?.seFue(j, escena.actor);
      const pierde = b.ganador === lado || pelea.tipo === 'salvaje' ? [] : ['¡Perdiste! Prepárate y vuelve a intentarlo.'];
      if (callar) return pierde.length ? pierde : null;
      if (pierde.length) this.h.dialogo(j, pierde);
      return null;
    }
    const mas = this.datos[t.id].guiones[j.variantes?.[t.id] ?? 0]?.[t.n] ? [`${t.id}#${t.n}`] : [];
    if (mas.length + t.cola.length && this.lanzar(j, [...mas, ...t.cola], { escena: escena.id })) return null;
    if (!escena.siempre) this.verla(j, escena);
    this.soltar(j);
    return null;
  }

  // Al aparecer junto a una puerta se mira hacia el cuarto
  haciaDentro(m, x, y, dir) {
    return puedePisar(m, x, y - 1, 0) && !puedePisar(m, x, y + 1, 0) ? 2 : puedePisar(m, x, y + 1, 0) && !puedePisar(m, x, y - 1, 0) ? 1 : dir;
  }

  // Quita lo que quedó congelado en la pantalla (perdiste la pelea de en medio, o no hubo más)
  soltar(j) { this.h.juego.enviar(j, { t: 'cine_cierra' }); }

  // Donde te dejó la escena; los demás te ven ahí
  quedar(j, [x, y, dir]) {
    const juego = this.h.juego, m = juego.mapaDe(j);
    if (esEntero(x, 0, m.ancho - 1) && esEntero(y, 0, m.alto - 1) && puedePisar(m, x, y, 0)) {
      Object.assign(j, { x, y, elev: celda(m, x, y) & 15, surf: esAgua(m, x, y) });
    }
    if (esEntero(dir, 1, 4)) j.dir = dir;
    juego.difundirEn(j.mapa, { t: 'paso', id: j.id, x: j.x, y: j.y, dir: j.dir, correr: false }, j);
    juego.corregir(j);
  }

  // Los objetos y el POKéMON de la escena. Las MO de las medallas del proyecto no se dan aquí, y lo que ya da el paso no
  // se repite.
  regalar(j, p, de) {
    const h = this.h, mos = new Set(Object.values(h.region?.regalos ?? {}).flat().map((o) => h.datos?.idObj(o)));
    if (de && this.porId.get(de.id) === de) for (const [sp, nivel] of p.pokes ?? []) h.darPokemon(j, sp, nivel);
    const ya = new Set((Array.isArray(de?.da) ? de.da : []).map((o) => h.datos?.idObj(Array.isArray(o) ? o[0] : o)));
    for (const [id, n] of p.da ?? []) if (!ya.has(id) && !mos.has(id)) h.juego.mochila?.regalar(j, id, n);
  }

  // ------------------------------------------------------------ BLASCO atrapa a RALTS

  // La pelea de demostración del juego: su ZIGZAGOON le da un PLACAJE a un RALTS y luego vuela la POKé BALL. Se juega
  // aquí de un jalón y se manda como a quien mira la pelea de otro.
  demostrar(j) {
    const { datos, juego } = this.h;
    if (!datos) return;
    const set = (nombre, nivel, movs) => ({
      especie: this.h.especieDe(nombre), nivel, movimientos: movs.map((m) => datos.idMov?.(m) ?? -1).filter((m) => m > 0), habilidad: 0, objeto: 0,
      tera: 0, naturaleza: 0, ivs: [15, 15, 15, 15, 15, 15], evs: [0, 0, 0, 0, 0, 0], exp: 0,
    });
    const zig = set('Zigzagoon', 7, ['Tackle', 'Growl', 'Tail Whip']), ralts = set('Ralts', 5, ['Growl']), bola = datos.idObj('Poké Ball');
    if (!zig.especie || !ralts.especie || !zig.movimientos.length || !ralts.movimientos.length) return;
    try {
      const b = new Batalla({
        datos, azar: new Azar(), tipo: 'salvaje',
        lados: [
          { nombre: 'BLASCO', equipo: [zig], mochila: new Map([[bola, 1]]) },
          { nombre: 'Salvaje', equipo: [ralts], ivs: [ralts.ivs], ia: true, salvaje: true },
        ],
      });
      const pelea = 2 ** 30 + j.id, eventos = b.iniciar();
      juego.enviar(j, { t: 'combate', pelea, rol: 'espectador', demo: true, lado: 0, tipo: 'salvaje', estilo: null, npc: null, nombres: b.lados.map((l) => l.nombre), estado: b.estado(), eventos, pide: null });
      for (const a of [{ tipo: 'mov', i: 0 }, { tipo: 'objeto', obj: bola }]) {
        if (a.obj) b.azar.entero = () => 0; // la POKé BALL no falla
        const r = b.elegir(0, a);
        if (r.error || b.fase === 'fin' && !r.eventos) break;
        juego.enviar(j, { t: 'combate_ev', pelea, eventos: r.eventos, estado: b.estado() });
        if (b.fase === 'fin') break;
      }
      juego.enviar(j, { t: 'combate_fin', pelea, ganador: 0, motivo: 'captura' });
    } catch (e) { juego.log(`error en la demostración de BLASCO: ${e.stack || e}`); }
  }
}
