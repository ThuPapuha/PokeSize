// Música y efectos del juego. El audio se sintetiza en audio/trabajador.js a partir de lo que
// sacó el extractor de la ROM, y aquí solo se reproduce (con bucle, como en el juego).
// Los navegadores no dejan sonar nada hasta que el jugador toca una tecla o hace clic: por eso
// activar() se llama desde esos eventos.
const GUARDADO = 'quetzal-online-sonido';
const VOLUMEN_MUSICA = 0.7;
const VOLUMEN_EFECTOS = 0.9;
const ESPERA_MINIMA = { choque: 280, seleccion: 60 }; // ms entre repeticiones del mismo efecto

// Cómo suena un grito en cada modo (CRY_MODE_*, los valores de PlayCryInternal en la ROM de Quetzal, 0x80f3a8a):
// l = cuadros que dura la nota antes de soltarse, r = release (0 = se corta), t = tono (15360 = tal cual),
// c = segunda voz con TUNE c (0 = no hay), v = volumen de 127, rev = la muestra al revés
export const MODOS_GRITO = [
  { l: 140, r: 0, t: 15360, c: 0, v: 120 }, // 0 normal
  { l: 20, r: 225, t: 15360, c: 0, v: 120 }, // 1 en combates dobles
  { l: 140, r: 225, t: 15600, c: 20, v: 90 }, // 2 al aparecer
  { l: 50, r: 200, t: 15800, c: 20, v: 90 }, // 3 agudo
  { l: 25, r: 100, t: 15600, c: 192, v: 90, rev: true }, // 4 eco (empieza)
  { l: 140, r: 200, t: 14440, c: 0, v: 120 }, // 5 al debilitarse
  { l: 140, r: 220, t: 15555, c: 192, v: 70 }, // 6 eco (termina)
  { l: 10, r: 100, t: 14848, c: 0, v: 120 }, // 7 Rugido (1)
  { l: 60, r: 225, t: 15616, c: 0, v: 120 }, // 8 Rugido (2)
  { l: 15, r: 125, t: 15200, c: 0, v: 120, rev: true }, // 9 Gruñido (1)
  { l: 100, r: 225, t: 15200, c: 0, v: 120 }, // 10 Gruñido (2)
  { l: 20, r: 225, t: 15000, c: 0, v: 120 }, // 11 débil, en dobles
  { l: 140, r: 0, t: 15000, c: 0, v: 120 }, // 12 débil
];
const ALIAS_GRITO = { normal: 0, encuentro: 2, debil: 5 };
const CUADROS = 59.7275; // cuadros por segundo del GBA: el MP2K avanza un tick por cuadro (tempo 150)

export class Sonido {
  constructor() {
    this.ctx = null;
    this.trabajador = null;
    this.pedidos = new Map();
    this.siguientePedido = 1;
    this.buffers = new Map(); // id -> Promise<{ buffer, inicio, fin }>
    this.efectos = {};
    this.disponibles = new Set();
    this.ultimo = {};
    this.idMusica = null;
    this.sonando = null;
    this.turno = 0;
    this.mudo = false;
    this.volumen = { musica: 10, efectos: 10 }; // de 0 a 10, como las barras de Ajustes
    try {
      const g = JSON.parse(localStorage.getItem(GUARDADO) || '{}');
      this.mudo = g.mudo === true;
      for (const k of ['musica', 'efectos']) if (Number.isInteger(g.volumen?.[k]) && g.volumen[k] >= 0 && g.volumen[k] <= 10) this.volumen[k] = g.volumen[k];
    } catch { /* nada guardado */ }
  }

  guardar() {
    try { localStorage.setItem(GUARDADO, JSON.stringify({ mudo: this.mudo, volumen: this.volumen })); } catch { /* sin almacenamiento */ }
  }

  // ganancia de un bus según su barra (al cuadrado: el oído nota más los cambios en lo bajo)
  ganancia(tipo) { return (tipo === 'musica' ? VOLUMEN_MUSICA : VOLUMEN_EFECTOS) * (this.volumen[tipo] / 10) ** 2; }

  // Ajustes: volumen de la música o de los efectos, de 0 a 10
  ponerVolumen(tipo, nivel) {
    if (!(tipo in this.volumen) || !Number.isInteger(nivel)) return;
    this.volumen[tipo] = Math.max(0, Math.min(10, nivel));
    this.guardar();
    const bus = tipo === 'musica' ? this.busMusica : this.busEfectos;
    const factor = tipo === 'musica' && this.gritando > 0 ? 85 / 256 : 1;
    if (this.ctx && bus) bus.gain.setTargetAtTime(this.ganancia(tipo) * factor, this.ctx.currentTime, 0.03);
  }

  // Lista de canciones y efectos que hay (de datos/indice.json)
  configurar(audio) {
    if (!audio || typeof audio !== 'object') return;
    for (const [nombre, id] of Object.entries(audio.efectos || {})) if (Number.isInteger(id)) this.efectos[nombre] = id;
    for (const id of Array.isArray(audio.canciones) ? audio.canciones : []) if (Number.isInteger(id)) this.disponibles.add(id);
  }

  // Llamar desde un clic o una tecla
  activar() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.salida = this.ctx.createGain();
      this.salida.gain.value = this.mudo ? 0 : 1;
      this.salida.connect(this.ctx.destination);
      this.busMusica = this.ctx.createGain();
      this.busMusica.gain.value = this.ganancia('musica');
      this.busMusica.connect(this.salida);
      this.busEfectos = this.ctx.createGain();
      this.busEfectos.gain.value = this.ganancia('efectos');
      this.busEfectos.connect(this.salida);
      // los efectos se preparan de una vez para que suenen sin retraso
      for (const id of Object.values(this.efectos)) this.cargar(id).catch(() => {});
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    if (this.idMusica !== null && !this.sonando) this.tocar(this.idMusica);
  }

  alternarMudo() {
    this.mudo = !this.mudo;
    this.guardar();
    if (this.ctx) this.salida.gain.setTargetAtTime(this.mudo ? 0 : 1, this.ctx.currentTime, 0.05);
    return this.mudo;
  }

  _trabajador() {
    if (!this.trabajador) {
      this.trabajador = new Worker(new URL('./audio/trabajador.js', import.meta.url), { type: 'module' });
      this.trabajador.onmessage = ({ data }) => {
        const p = this.pedidos.get(data?.pedido);
        if (!p) return;
        this.pedidos.delete(data.pedido);
        if (data.error) p.mal(new Error(data.error));
        else p.ok(data);
      };
      this.trabajador.onerror = (e) => {
        e.preventDefault?.();
        for (const p of this.pedidos.values()) p.mal(new Error('falló el sintetizador de audio'));
        this.pedidos.clear();
        this.trabajador = null;
      };
    }
    return this.trabajador;
  }

  cargar(id) {
    if (!this.buffers.has(id)) {
      const promesa = new Promise((ok, mal) => {
        const pedido = this.siguientePedido++;
        this.pedidos.set(pedido, { ok, mal });
        this._trabajador().postMessage({ pedido, id });
      }).then((d) => {
        if (!d.L.length) throw new Error(`la canción ${id} está vacía`);
        const buffer = this.ctx.createBuffer(2, d.L.length, d.hz);
        buffer.copyToChannel(d.L, 0);
        buffer.copyToChannel(d.R, 1);
        const bucle = Number.isInteger(d.inicioBucle) && Number.isInteger(d.finBucle) && d.finBucle > d.inicioBucle;
        return { buffer, inicio: bucle ? d.inicioBucle / d.hz : null, fin: bucle ? d.finBucle / d.hz : null };
      });
      promesa.catch(() => this.buffers.delete(id)); // reintentar la próxima vez
      this.buffers.set(id, promesa);
    }
    return this.buffers.get(id);
  }

  // Cambia la música de fondo (se funde con la anterior). null = silencio.
  musica(id) {
    const nuevo = Number.isInteger(id) && this.disponibles.has(id) ? id : null;
    if (nuevo === this.idMusica && (this.sonando || !this.ctx)) return;
    this.idMusica = nuevo;
    this._apagarMusica();
    if (nuevo !== null && this.ctx) this.tocar(nuevo);
  }

  _apagarMusica() {
    this.turno++;
    const s = this.sonando;
    this.sonando = null;
    if (!s?.fuente || !this.ctx) return; // nada sonando (o todavía sintetizándose)
    const t = this.ctx.currentTime;
    s.ganancia.gain.cancelScheduledValues(t);
    s.ganancia.gain.setValueAtTime(s.ganancia.gain.value, t);
    s.ganancia.gain.linearRampToValueAtTime(0, t + 0.6);
    s.fuente.stop(t + 0.65);
  }

  async tocar(id) {
    const turno = ++this.turno;
    this.sonando = { pendiente: true }; // evita pedirla dos veces mientras se sintetiza
    let pista;
    try { pista = await this.cargar(id); } catch (e) {
      if (turno === this.turno) this.sonando = null;
      console.warn('Música:', e.message);
      return;
    }
    if (turno !== this.turno || !this.ctx) return;
    const fuente = this.ctx.createBufferSource();
    fuente.buffer = pista.buffer;
    if (pista.inicio !== null) {
      fuente.loop = true;
      fuente.loopStart = pista.inicio;
      fuente.loopEnd = pista.fin;
    }
    const ganancia = this.ctx.createGain();
    const t = this.ctx.currentTime;
    ganancia.gain.setValueAtTime(0, t);
    ganancia.gain.linearRampToValueAtTime(1, t + 0.25);
    fuente.connect(ganancia).connect(this.busMusica);
    fuente.start(t);
    fuente.onended = () => { if (this.sonando?.fuente === fuente) this.sonando = null; };
    this.sonando = { fuente, ganancia };
  }

  parar() {
    this.idMusica = null;
    this._apagarMusica();
  }

  // Sintetiza de antemano un efecto (los de las animaciones de los movimientos)
  prepararSe(id) {
    if (this.ctx && Number.isInteger(id) && this.disponibles.has(id)) this.cargar(id).catch(() => {});
  }

  // Toca cualquier efecto extraído por su número, con paneo (-1 izquierda … 1 derecha)
  se(id, pan = 0) {
    if (!this.ctx || this.ctx.state !== 'running' || this.mudo || !Number.isInteger(id) || !this.disponibles.has(id)) return;
    this.cargar(id).then(({ buffer }) => {
      const fuente = this.ctx.createBufferSource();
      fuente.buffer = buffer;
      let nodo = fuente;
      if (pan && this.ctx.createStereoPanner) {
        const p = this.ctx.createStereoPanner();
        p.pan.value = Math.max(-1, Math.min(1, pan));
        nodo = fuente.connect(p);
      }
      nodo.connect(this.busEfectos);
      fuente.start();
    }).catch(() => {});
  }

  // Una fanfarria (un efecto largo, como MUS_RG_CAUGHT_INTRO al atrapar) y, cuando acaba, despues() (la música que
  // sigue). Sin sonido o si no está, despues() de una vez.
  fanfarria(id, despues = () => {}) {
    if (!this.ctx || this.ctx.state !== 'running' || this.mudo || !Number.isInteger(id) || !this.disponibles.has(id)) { despues(); return; }
    this.cargar(id).then(({ buffer }) => {
      const fuente = this.ctx.createBufferSource();
      fuente.buffer = buffer;
      fuente.connect(this.busEfectos);
      fuente.onended = () => despues();
      fuente.start();
    }).catch(() => despues());
  }

  // ---- Gritos de los Pokémon (datos/audio/gritos: PCM de 8 bits sacado de la ROM, o de internet los que la ROM no
  // trae), se piden cuando hacen falta. modo: un número CRY_MODE_* (0-12, ver MODOS_GRITO) o 'normal', 'encuentro'
  // (al aparecer un salvaje) o 'debil' (al debilitarse). Mientras suena, la música baja (como en el juego).
  grito(sp, pan = 0, modo = 'normal') {
    if (!this.ctx || this.ctx.state !== 'running' || this.mudo || !Number.isInteger(sp) || sp <= 0) return;
    this.indiceGritos ??= fetch('/datos/audio/gritos.json').then((r) => (r.ok ? r.json() : null)).catch(() => null);
    this.indiceGritos.then((ind) => {
      const k = ind?.de?.[sp];
      const hz = Number.isInteger(k) && k > 0 ? ind.hz?.[k] : null;
      if (!Number.isInteger(hz) || hz < 3000 || hz > 48000) return;
      this.cargarGrito(k, hz).then((buffer) => this.tocarGrito(buffer, pan, modo)).catch(() => {});
    });
  }

  cargarGrito(k, hz) {
    this.gritos ??= new Map();
    if (!this.gritos.has(k)) {
      if (this.gritos.size > 80) this.gritos.delete(this.gritos.keys().next().value);
      const p = fetch(`/datos/audio/gritos/${k}.pcm`).then((r) => {
        if (!r.ok) throw new Error('sin grito');
        return r.arrayBuffer();
      }).then((datos) => {
        const pcm = new Int8Array(datos);
        if (!pcm.length || pcm.length > 0x100000) throw new Error('grito vacío');
        const buffer = this.ctx.createBuffer(1, pcm.length, hz);
        const canal = buffer.getChannelData(0);
        for (let i = 0; i < pcm.length; i++) canal[i] = pcm[i] / 128;
        return buffer;
      });
      p.catch(() => this.gritos.delete(k));
      this.gritos.set(k, p);
    }
    return this.gritos.get(k);
  }

  tocarGrito(buffer, pan, modo) {
    const m = MODOS_GRITO[ALIAS_GRITO[modo] ?? modo] ?? MODOS_GRITO[0];
    const t = this.ctx.currentTime;
    // la nota dura m.l cuadros y luego se suelta: con release 0 se corta, si no se apaga multiplicándose por r/256
    // en cada cuadro (como el envolvente del MP2K)
    const suelta = t + m.l / CUADROS, fin = m.r ? suelta + 6 * (1 / CUADROS) / Math.log(256 / m.r) : suelta;
    const salida = this.ctx.createGain();
    salida.gain.setValueAtTime(m.v / 127 * (m.c ? Math.SQRT1_2 : 1), t);
    if (m.r) salida.gain.setTargetAtTime(0, suelta, (1 / CUADROS) / Math.log(256 / m.r));
    let nodo = salida;
    if (pan && this.ctx.createStereoPanner) {
      const p = this.ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      nodo = nodo.connect(p);
    }
    nodo.connect(this.busEfectos);
    const muestra = m.rev ? this.alReves(buffer) : buffer;
    // la segunda voz (el "coro" de los gritos de encuentro y eco): la misma muestra con TUNE m.c, desafinada
    // (m.c - 64)/64 semitonos; las dos con el mismo volumen
    const voces = [0];
    if (m.c) voces.push((((m.c - 64) << 24) >> 24) / 64);
    const fuentes = voces.map((semitonos) => {
      const f = this.ctx.createBufferSource();
      f.buffer = muestra;
      f.playbackRate.value = 2 ** ((m.t - 15360) / 256 / 12 + semitonos / 12);
      f.connect(salida);
      f.start(t);
      f.stop(fin);
      return f;
    });
    // la música baja a un tercio mientras suena el grito
    this.gritando = (this.gritando ?? 0) + 1;
    this.busMusica.gain.setTargetAtTime(this.ganancia('musica') * 85 / 256, t, 0.03);
    fuentes[0].onended = () => {
      if (--this.gritando > 0 || !this.ctx) return;
      this.busMusica.gain.setTargetAtTime(this.ganancia('musica'), this.ctx.currentTime, 0.15);
    };
  }

  // La muestra al revés (gCryTable_Reverse), guardada junto a la normal
  alReves(buffer) {
    this.reves ??= new WeakMap();
    if (!this.reves.has(buffer)) {
      const r = this.ctx.createBuffer(1, buffer.length, buffer.sampleRate);
      const de = buffer.getChannelData(0), a = r.getChannelData(0);
      for (let i = 0, n = de.length; i < n; i++) a[i] = de[n - 1 - i];
      this.reves.set(buffer, r);
    }
    return this.reves.get(buffer);
  }

  efecto(nombre) {
    const id = this.efectos[nombre];
    if (!this.ctx || this.ctx.state !== 'running' || this.mudo || !Number.isInteger(id)) return;
    const ahora = performance.now();
    if (ahora - (this.ultimo[nombre] || 0) < (ESPERA_MINIMA[nombre] || 0)) return;
    this.ultimo[nombre] = ahora;
    this.cargar(id).then(({ buffer }) => {
      const fuente = this.ctx.createBufferSource();
      fuente.buffer = buffer;
      fuente.connect(this.busEfectos);
      fuente.start();
    }).catch(() => {});
  }
}
