// Esperar a los amigos: el primero que llega abre una sala, los demás se unen y, cuando la llenan, la empieza el primero o se
// acaba la espera, arranca con los que haya. La usan los CONCURSOS y la LICUABAYAS en modo conexión.
const ESPERA_MS = 60000, CUPO = 4;

export class Salas {
  // cambia(sala): avísales quiénes están; empieza(sala): ya
  constructor({ cambia, empieza }) { Object.assign(this, { cambia, empieza, lista: new Map() }); }

  de(j) { return [...this.lista.values()].find((s) => s.gente.some((q) => q.j === j)) ?? null; }

  // true si la abrió él; false si se unió a una (null: ya estaba en otra)
  entrar(clave, j, datos = {}) {
    if (this.de(j)) return null;
    let s = this.lista.get(clave);
    const nueva = !s;
    if (nueva) {
      s = { clave, gente: [], hasta: Date.now() + ESPERA_MS };
      s.reloj = setTimeout(() => this.arrancar(s), ESPERA_MS);
      s.reloj.unref?.();
      this.lista.set(clave, s);
    }
    s.gente.push({ j, ...datos });
    if (s.gente.length >= CUPO) this.arrancar(s); else this.cambia(s);
    return nueva;
  }

  salir(j) {
    const s = this.de(j);
    if (!s) return false;
    s.gente = s.gente.filter((q) => q.j !== j);
    if (s.gente.length) this.cambia(s); else this.quitar(s);
    return true;
  }

  // El que la abrió no quiere esperar más
  ya(j) { const s = this.de(j); if (s && s.gente[0].j === j) this.arrancar(s); }

  arrancar(s) { if (this.lista.get(s.clave) === s) { this.quitar(s); this.empieza(s); } }
  quitar(s) { clearTimeout(s.reloj); this.lista.delete(s.clave); }
  cerrar() { for (const s of [...this.lista.values()]) this.quitar(s); }
}
