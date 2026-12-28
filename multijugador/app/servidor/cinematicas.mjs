// Cuándo toca cada cinemática. Lo que pasa en ellas (quién camina, qué dice) lo sacó herramientas/cinematicas.mjs de la
// ROM a datos/cinematicas.json; el navegador solo las reproduce (publico/cinematica.js) y avisa al terminar. Aquí se
// decide cuál, se cuida que nadie se mueva mientras dura, se dan sus objetos, empieza la pelea de en medio y se sigue
// con lo que venga. Sin ese archivo todo funciona igual, solo con texto.
//
// En historia/<región>.json, un paso puede traer:
//   cine   ["norman"]     las escenas de antes de la pelea (o las del paso, si no hay). "museo#1" es la segunda parte
//   tras   ["museo#2"]    las de después de ganar; si no dice, lo que quede de la última de `cine`
//   sigue  true           al terminar empieza el paso siguiente, si es aquí mismo
// y la lista `escenas` son las que no son de un paso: { id, cine, npc? | actor? | rompe?, desde?, hasta?, siempre?, visita?, paga?, cura?, reta?, grupo? }.
// Las que tienen peleas dentro usan el equipo de la ROM (`peleas` en datos/cinematicas.json) y siguen si ganas.
// Dónde empiezan lo dice la escena: al pisar sus casillas, al entrar al mapa o al hablarle a `npc` (su número en la
// ROM), a `actor`, o al romper una roca de `rompe` ([[x, y], ...]). Las que ya viste quedan en tu historia ("e:<id>" vale como un paso en desde, hasta y fin); las de
// `siempre` son guardias: salen cada vez que pisas ahí hasta que se cumpla `hasta` (con `visita`, una vez cada que entras al
// mapa: el altar de la TORRE POKéMON). Con `pide`, solo si llevas ese equipo (servidor/legendarios.mjs). `reta`: al terminar pelea contigo ese entrenador del proyecto (el campeón). `trasInicial` de un paso que elige inicial: las tres escenas de tu rival tomando el
// suyo, según sea de fuego, planta o agua; en sus textos {INICIAL_RIVAL} es cuál es. `si: { marca: n }`: solo con esa marca (ver
// Historia.marcado) y `pone: { marca: n }` la cambia al terminar; `para: true`: al acabar no empieza la de la casilla donde te
// dejó (carros y remolinos). `toma: ["Oran Berry", 1]` te quita ese objeto y `entrega: { especies: [21], nivel? }` un POKéMON
// del equipo: si no lo llevas (o no se cumple `pide`) te dicen lo que trae la escena en `sin`; `dir: [1, 4]`: solo si le hablas mirando hacia ahí (el
// FARFETCH’D del ENCINAR, que huye según por dónde te acerques).
import { Batalla } from './combate/motor.mjs';
import { Azar, puedePelear } from './combate/pokemon.mjs';
import { celda, esAgua, rivalEsBruno, puedePisar, DIRECCIONES } from '../publico/reglas.js';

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
      .map((e) => ({
        ...e, cine: lista(e.cine ?? e.id), mapa: this.datos[separar(lista(e.cine ?? e.id)[0]).id].mapa,
        ...(e.toma ? { toma: [historia.datos?.idObj(e.toma[0]), e.toma[1] ?? 1] } : {}),
      }));
    this.porId = new Map(this.escenas.map((e) => [e.id, e]));
    this.hastas = new Map(); // de cada escena suelta (o su grupo), los pasos desde los que ya no sale
    for (const e of this.escenas) {
      const pasos = (e.hasta ?? '').split('|').filter((p) => p && !p.includes(':')); // (los "e:" y "t:" no cuentan: son otras cosas que ver)
      for (const id of [e.id, e.grupo].filter(Boolean)) (this.hastas.get(id) ?? this.hastas.set(id, []).get(id)).push(pasos);
    }
  }

  tiene(refs) { const l = lista(refs); return l.length > 0 && l.every((r) => this.datos[separar(r).id]); }

  // La primera escena de un paso, si las tiene todas
  dePaso(paso) { return paso && this.tiene(paso.cine) ? this.datos[separar(lista(paso.cine)[0]).id] : null; }

  // Dónde empieza la escena de un paso que no es de hablarle a alguien que ya se ve: [mapa, x, y]
  lugar(j, paso) {
    const suelta = paso.cuando?.startsWith('e:') ? this.porId.get(paso.cuando.slice(2)) : null; // el paso es ver esa escena
    const d = suelta ? this.datos[separar(suelta.cine[0]).id] : this.dePaso(paso);
    if (!d || d.tipo === 'npc' || (paso.actor && this.h.sitios.actores?.[paso.actor] && this.h.visible(j, paso.actor))) return null;
    const c = Object.keys(d.claves).map((k) => k.split('|')[0].split(',').map(Number)).find((k) => k.length === 2 && k.every(Number.isInteger));
    return c ? [d.mapa, ...c] : null;
  }

  activa(j) { return Boolean(j.cine && j.cine.mapa === j.mapa && j.cine.hasta > Date.now()); }

  vista(j, id) { return j.historia?.escenas?.has(id) === true; }

  // ¿Esa escena suelta ya no va a salir? Tu historia pasó del paso de su `hasta` sin verla (una partida de antes de que la
  // escena existiera): lo que esperaba a que la vieras, como quien tapa la RUTA 30 hasta que MAMÁ se despide, no espera más
  caduca(j, id) { return this.hastas.get(id)?.every((pasos) => pasos.some((p) => this.h.hecho(j, p))) === true; }

  // ¿Toca ahora? mira: también lo que pide (con false, solo si es su momento: a quien le falta algo se le dice `sin`)
  toca(j, e, mira = true) {
    const h = this.h;
    if (e.visita && j.cineVisita && j.cineVisita.mapa === j.mapa && j.cineVisita.ids.has(e.id)) return false; // ya salió desde que entraste
    return (e.siempre || !(this.vista(j, e.id) || (e.grupo && this.vista(j, e.grupo)))) && (!e.desde || h.hecho(j, e.desde)) && !(e.hasta && h.hecho(j, e.hasta))
      && (!mira || ((!e.pide || h.legendarios.deja(j, e.pide)) && this.trae(j, e))) && (!Array.isArray(e.dir) || e.dir.includes(j.dir)) && h.marcado(j, e.si);
  }

  // ¿Llevas lo que te van a quitar? `toma`: [objeto, cuántos] de la mochila; `entrega`: un POKéMON del equipo
  trae(j, e) {
    if (e.toma && !((j.mochila?.get?.(e.toma[0]) ?? 0) >= e.toma[1])) return false;
    return !e.entrega || this.entregable(j, e.entrega) >= 0;
  }

  // Cuál de tu equipo puedes entregar: el de menos nivel de esas especies. Nunca uno de otros colores, ni el último que
  // puede pelear, ni uno con un objeto que ya no te cabe en la mochila.
  entregable(j, { especies, nivel = 1 }) {
    const l = j.equipo ?? [], mo = this.h.juego.mochila;
    const sirve = l.map((p, i) => i).filter((i) => especies.includes(l[i].especie) && l[i].nivel >= nivel && !l[i].shiny
      && l.some((p, k) => k !== i && p.ps !== 0) && (!l[i].objeto || mo?.cabe(j, l[i].objeto, 1)));
    return sirve.sort((a, b) => l[a].nivel - l[b].nivel)[0] ?? -1;
  }

  // Lo que te piden, al terminar la escena
  entregar(j, e) {
    const { juego } = this.h, mo = juego.mochila;
    if (e.toma && this.trae(j, { toma: e.toma })) { mo.quitar(j, ...e.toma); mo.guardar(j); mo.enviar(j, ''); }
    const i = e.entrega ? this.entregable(j, e.entrega) : -1;
    if (i < 0) return;
    const [p] = j.equipo.splice(i, 1);
    if (p.objeto) { mo.sumar(j, p.objeto, 1); mo.guardar(j); mo.enviar(j, ''); }
    juego.quitadoDelEquipo?.(j, i);
    this.h.guardarEquipo(j);
    juego.enviar(j, { t: 'equipo_ok', equipo: j.equipo, desde: 'historia', caja: j.caja });
  }

  // Lo que empieza al pisar (x, y) en su mapa: { paso } | { escena } | null (menos: una escena que no cuenta)
  en(j, x, y, menos = null) {
    const clave = `${x},${y}`, vale = (d) => d?.tipo === 'cas' && d.mapa === j.mapa && d.claves[clave] !== undefined;
    const paso = this.h.actuales(j).find((p) => vale(this.dePaso(p)));
    if (paso) return { paso };
    const escena = this.escenas.find((e) => e !== menos && e.mapa === j.mapa && vale(this.datos[separar(e.cine[0]).id]) && this.toca(j, e));
    return escena ? { escena } : null;
  }

  libre(j) {
    return this.h.activa(j) && !j.cineViaje && !j.pelea && !j.trato && !this.activa(j) && j.escena?.mapa !== j.mapa && !(j.historiaEspera?.hasta > Date.now());
  }

  // acaba: la escena suelta que te dejó aquí. Si acabas donde empieza («La puerta está cerrada»), para que salga otra vez hay
  // que volver a pisar: si no, no se acabaría nunca
  alPisar(j, acaba = null) {
    if (!this.libre(j)) return false;
    const q = this.en(j, j.x, j.y, acaba);
    if (!q) return false;
    if (q.paso) { this.h.empezarPaso(j, q.paso); return true; }
    return this.empezarEscena(j, q.escena);
  }

  // Al entrar a un mapa (o al conectarte): las que empiezan solas
  alLlegar(j) {
    j.cineVisita = null;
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
    const suyas = this.escenas.filter((x) => x.mapa === j.mapa && ((x.actor && x.actor === n.actor) || (Number.isInteger(x.npc) && x.npc === this.numero(n))));
    const e = suyas.find((x) => this.toca(j, x));
    if (e) return this.empezarEscena(j, e);
    const sin = suyas.map((x) => this.toca(j, x, false) && this.datos[separar(x.cine[0]).id].sin).find(Boolean); // no llevas lo que pide
    if (sin) this.h.dialogo(j, sin);
    return Boolean(sin);
  }

  // Empieza la escena de ese actor sin hablarle (lo despertó un acertijo), si toca
  deActor(j, actor) {
    const e = this.libre(j) ? this.escenas.find((x) => x.actor === actor && x.mapa === j.mapa && this.toca(j, x)) : null;
    return e ? this.empezarEscena(j, e) : false;
  }

  // El número en la ROM de un NPC del mapa. Los que sacó herramientas/gente.mjs («evento-…») y los que salen o se van
  // (propios) son la gente de siempre; los personajes escritos a mano tienen lo suyo (`actor`).
  numero(n) {
    if (!n.actor || n.actor.startsWith('propio-') || n.rom !== undefined) return n.i ?? n.rom; // (`rom`: un entrenador del proyecto)
    return n.actor.startsWith('evento-') ? this.h.actores[n.actor]?.eventoRom : undefined;
  }

  // Rompiste con una MO la roca (x, y) de tu mapa
  alRomper(j, x, y) {
    if (!this.libre(j)) return false;
    const e = this.escenas.find((k) => k.mapa === j.mapa && Array.isArray(k.rompe) && k.rompe.some(([a, b]) => a === x && b === y) && this.toca(j, k));
    return e ? this.empezarEscena(j, e) : false;
  }

  empezarEscena(j, e, resuelta = false) {
    // antes hay que armar una imagen (`panel`: de qué POKéMON; los de las RUINAS ALFA)
    if (e.panel && !resuelta) { this.h.juego.acertijos.panel(j, e.panel, () => { if (this.libre(j) && this.toca(j, e)) this.empezarEscena(j, e, true); }); return true; }
    // con una pelea adentro hace falta poder pelear
    if (this.datos[separar(e.cine[0]).id].guiones.some((g) => g.some((p) => p.pelea || p.salvaje)) && !(j.equipo?.length && puedePelear(j.equipo))) return false;
    // quien te vende algo (el MAGIKARP de la RUTA 4) y no te alcanza
    if (e.paga && (Number.isInteger(e.npc) || e.siempre) && !(j.dinero >= e.paga)) {
      const t = this.datos[separar(e.cine[0]).id].guiones[0][0].ops.find((o) => o[0] === 't')?.[1];
      this.h.dialogo(j, [...(t ? [t] : []), '¡No tienes suficiente dinero!']);
      return true;
    }
    if (e.visita) { if (j.cineVisita?.mapa !== j.mapa) j.cineVisita = { mapa: j.mapa, ids: new Set() }; j.cineVisita.ids.add(e.id); }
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
    const chica = rivalEsBruno(j.personaje), claves = [`${j.x},${j.y}`, `d${j.dir}`, Object.keys(d.claves).find((k) => !/[@|]/.test(k))];
    const rival = `@${this.h.tipoRival(j)}`; // lo que cambia según el inicial de tu rival (`inicial` en su archivo)
    for (const c of claves) {
      const k = [c + rival, c].flatMap((q) => (chica ? [d.claves[`${q}|1`], d.claves[q]] : [d.claves[q]])).find((q) => q !== undefined);
      if (k !== undefined) return k;
    }
    return 0;
  }

  // Los pasos para llegar caminando de donde estás a (x, y), o [] si ya estás ahí o no hay por dónde
  camino(j, x, y) {
    const juego = this.h.juego, m = juego.mapaDe(j), previo = new Map([[`${j.x},${j.y}`, null]]), cola = [[j.x, j.y]];
    for (let q = 0; q < cola.length && q < 400; q++) {
      const [cx, cy] = cola[q];
      if (cx === x && cy === y) {
        const r = [];
        for (let k = `${x},${y}`; previo.get(k); k = previo.get(k)[0]) r.unshift(7 + previo.get(k)[1]);
        return r;
      }
      for (const [d, [dx, dy]] of Object.entries(DIRECCIONES)) {
        const nx = cx + dx, ny = cy + dy, k = `${nx},${ny}`;
        if (previo.has(k) || !puedePisar(m, nx, ny, j.elev ?? 0) || juego.npcs.en(m, nx, ny, j)) continue;
        previo.set(k, [`${cx},${cy}`, Number(d)]);
        cola.push([nx, ny]);
      }
    }
    return [];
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
    const pasos = luego.acercar && !d.aqui ? this.camino(j, p.inicio[0], p.inicio[1]) : []; // de donde estás a donde empieza
    if (pasos.length) previo.push(['m', 255, [...pasos, p.inicio[2] - 1]], ['w', 255]);
    const cria = (p.pokes ?? []).map(([sp]) => sp).find(Array.isArray), nace = cria?.[Math.floor(Math.random() * cria.length)]; // del HUEVO RARO sale uno de varios
    if (nace) j.cine.nace = nace;
    const huecos = { '{INICIAL_RIVAL}': j.historia?.rival, '{NACE}': nace }, nombre = (sp) => this.h.datos?.especie(sp)?.n ?? '';
    const ops = p.ops.map((o) => (o[0] === 't' && /\{(INICIAL_RIVAL|NACE)\}/.test(o[1]) ? ['t', Object.entries(huecos).reduce((t, [k, sp]) => t.replaceAll(k, nombre(sp)), o[1]), ...o.slice(2)] : o[0] === 'grito' && !o[1] && nace ? ['grito', nace] : o));
    const dado = n === 0 ? this.porId.get(luego.escena)?.entrega : null, cual = dado ? j.equipo[this.entregable(j, dado)] : null;
    if (cual) previo.push(['t', `(Le entregarías a ${nombre(cual.especie).toUpperCase()}, de nivel ${cual.nivel}.)`]);
    this.h.juego.enviar(j, {
      t: 'cinematica', id: `${id}#${n}`, ops: [...previo, ...ops], actores: p.actores, inicio: d.aqui || pasos.length ? [j.x, j.y, j.dir] : p.inicio,
      ocultar: this.dobles(j, partes, paso?.actor, this.porId.get(luego.escena)),
      // al terminar se queda todo como está: viene una pelea, otra parte o el viaje a otro mapa
      sigue: Boolean(p.pelea || p.salvaje || p.demo || p.viaje || cola.length || this.porId.get(luego.escena)?.reta || (luego.paso && (paso?.pelea || paso?.encuentro))),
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
      const suyo = s.n.rom ?? (s.n.actor ? a?.eventoRom ?? Number(/^evento-\d+-\d+-(\d+)$/.exec(s.n.actor)?.[1] ?? NaN) : s.n.i);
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
    this.regalar(j, p, paso ?? escena, c.nace);
    if ((p.cura || escena?.cura) && j.equipo?.length) juego.mochila?.curar(j); // descansaste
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
    if (acaba && escena) {
      if (!escena.siempre) this.verla(j, escena);
      else {
        this.entregar(j, escena);
        if (esEntero(escena.paga, 1, 999999)) juego.mochila?.cobrar(j, escena.paga);
      }
      if (escena.pone) h.marcar(j, escena.pone);
    }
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
    if (escena?.reta && !va && this.retar(j, escena.reta)) return undefined;
    if (!va && !this.activa(j)) { this.soltar(j); if (!escena?.para) this.alPisar(j, escena); }
    return undefined;
  }

  // Lo que se dijeron ya fue en la escena: a pelear. false si ya le ganaste o no puedes pelear
  retar(j, clave) {
    const juego = this.h.juego, i = juego.npcs.de(juego.mapaDe(j)).findIndex((o) => o?.n?.ruta === clave);
    if (i < 0 || !j.equipo?.length) return false;
    juego.entrenadores?.pelear(j, { i, clave });
    return Boolean(j.pelea);
  }

  // Una escena suelta queda vista
  verla(j, e) {
    const h = this.h;
    this.entregar(j, e);
    j.historia.escenas.add(e.id);
    if (e.grupo) j.historia.escenas.add(e.grupo); // la misma en varios mapas (el Team Rocket, DIALGA): con una basta
    if (esEntero(e.paga, 1, 999999)) h.juego.mochila?.cobrar(j, e.paga); // la entrada del MUSEO
    h.guardar(j);
    h.enviarEstado(j, false);
    h.revisarSolos(j); // el paso que era verla
    h.juego.entrenadores?.alPasar(j, `e:${e.id}`); // la medalla que esperaba esto
  }

  // La pelea de en medio de una escena suelta: con el equipo que ese entrenador lleva en la ROM, o el POKéMON fijo
  pelear(j, c, escena, p) {
    const h = this.h, juego = h.juego;
    j.cineTras = { id: c.id, n: c.n + 1, cola: c.cola, escena: escena.id };
    if (p.salvaje) h.empezarEncuentro(j, { id: `e:${escena.id}`, encuentro: { especie: p.salvaje[0], nivel: p.salvaje[1], shiny: p.salvaje[2] === 1 } });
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
  regalar(j, p, de, nace) {
    const h = this.h, mos = new Set(Object.values(h.region?.regalos ?? {}).flat().map((o) => h.datos?.idObj(o)));
    if (de && this.porId.get(de.id) === de) {
      for (const [sp, nivel, trae] of p.pokes ?? []) h.darPokemon(j, Array.isArray(sp) ? nace ?? sp[0] : sp, nivel, trae);
      if (p.dinero) h.juego.mochila?.pagar(j, p.dinero);
    }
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
