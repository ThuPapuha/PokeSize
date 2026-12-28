// Los acertijos de las ISLAS SETE que no se parecen a los demás (servidor/acertijos.mjs dice qué hace cada función de un tipo;
// lo de cada mapa lo saca de la ROM herramientas/sete.mjs).

export const TIPOS_SETE = {
  // La puerta del ALMACÉN ROCKET: con una sola contraseña no abre
  clave: {
    ver({ a, j, c, listo, r }) { if (!listo && !a.fijo(j).has(c.hecho)) r.parches = c.cerrada; },
    frente({ a, j, c, listo }, x, y) {
      if (!c.mira.some(([mx, my]) => mx === x && my === y)) return false;
      if (listo || a.fijo(j).has(c.hecho)) { a.decir(j, [c.textos.abierta]); return true; }
      if (!a.hecho(j, c.segunda)) { a.decir(j, [c.textos.una]); return true; }
      a.contar(j, [c.textos.dos], () => { a.fijar(j, c.hecho); a.refrescar(j, 'interruptor'); });
      return true;
    },
  },

  // La LLAVE TANOBY: con las siete rocas en sus botones despiertan las ruinas (y las rocas se quedan ahí)
  llave: {
    ver({ a, j, base, c, r }) {
      if (!a.fijo(j).has(c.hecho)) return;
      for (const [rom, x, y] of c.quedan) { const i = base.npcs.findIndex((n) => n?.i === rom); if (i >= 0) r.npcs.set(i, { x, y, dir: 1 }); }
    },
    // empujaste una: ¿quedó en un botón?
    roca({ a, j, base, c, e }, { x, y }) {
      if (a.fijo(j).has(c.hecho) || !c.botones.some(([bx, by]) => bx === x && by === y)) return false;
      const puestas = c.botones.filter(([bx, by]) => base.rocas.r.some(([i]) => {
        const k = e.m.findIndex((v, q) => q % 3 === 0 && v === i), [rx, ry] = k >= 0 ? [e.m[k + 1], e.m[k + 2]] : [base.npcs[i].x, base.npcs[i].y];
        return rx === bx && ry === by;
      }));
      if (puestas.length < c.botones.length) return 'interruptor';
      a.fijar(j, c.hecho);
      a.decir(j, [c.texto]);
      a.juego.log?.(`${j.nombre} abrió las CÁMARAS TANOBY`);
      return 'terremoto';
    },
  },

  // Las CÁMARAS TANOBY: nada salvaje hasta que se abren
  dormidas: { ver({ a, j, c, r }) { if (!a.fijo(j).has(c.hecho)) r.extra = { duerme: 1 }; } },

  // El triángulo de ISLA ORIGEN: cada toque lo lleva al siguiente lugar si llegaste con los pasos justos; si no, al principio.
  // El último lo despierta. n: en qué lugar va; p: pasos desde el último toque
  triangulo: {
    nuevo: () => ({ n: 0, p: 0 }),
    cual: ({ base, c }) => base.npcs.findIndex((n) => n?.mudo && n.i === c.hablan[0]),
    ver(q) {
      const { a, j, base, c, e, r } = q, i = TIPOS_SETE.triangulo.cual(q);
      if (i < 0) return;
      const [x, y] = c.sitios[e.n] ?? c.sitios[0];
      if (a.fijo(j).has(c.hecho)) r.npcs.set(i, { x: base.npcs[i].x, y: base.npcs[i].y, dir: 1, quitado: true });
      else r.npcs.set(i, { x, y, dir: 1 });
    },
    pisar({ e }) { e.p = Math.min(e.p + 1, 999); return false; },
    hablar(q, i) {
      const { a, j, c, e } = q;
      if (i !== TIPOS_SETE.triangulo.cual(q) || a.fijo(j).has(c.hecho)) return false;
      const lejos = e.n > 0 && e.p > c.pasos[e.n - 1];
      e.p = 0;
      if (!lejos && e.n === c.sitios.length - 1) {
        a.fijar(j, c.hecho);
        a.refrescar(j, 'derrumbe');
        const h = a.juego.historiaDe(j);
        h?.enviarEstado(j); // (ya se ve ahí, por si te vas y vuelves)
        h?.cine?.deActor(j, 'legendario-deoxys');
        return true;
      }
      e.n = lejos ? 0 : e.n + 1;
      a.refrescar(j, lejos ? 'choque' : 'plataforma');
      return true;
    },
  },
};
