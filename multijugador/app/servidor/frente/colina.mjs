// La COLINA DESAFÍO: una carrera de la recepción a la azotea. Son cuatro pisos, con dos entrenadores en cada uno (los de la ROM,
// datos/frente.json `colina`: cuatro desafíos distintos), que van al nivel del más alto de los tuyos. Entras con todo tu equipo (una
// copia, sana) y nadie lo cura en el camino. Arriba, el dueño para el reloj y te da algo, mejor mientras menos hayas tardado: una vez al
// día por desafío. En la cuenta (`frente`): tiempos { desafío: ms }, colina { dia, dados: [desafíos] }. El PANEL de TIEMPOS enseña los mejores.
import { Laberinto, HUECO } from './laberinto.mjs';

export const MODOS = ['NORMAL', 'VARIADO', 'ÚNICO', 'EXPERTO'];
export const RECEPCION = '26.60', AZOTEA = '26.65';
const PISOS = ['26.61', '26.62', '26.63', '26.64'], FILA = 5; // de aquí para abajo cambia cada piso
const MINUTOS = [12, 13, 14, 16, 18]; // menos de 12, el premio grande; y luego los demás, en orden
export const TIEMPO_MAX = 3599000;

const hoy = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
export const enReloj = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;

export class Colina extends Laberinto {
  // (lo que cambia en la TORRE DESAFÍO: servidor/frente/desafio.mjs)
  sitio = 'colina';
  titulo = 'COLINA DESAFÍO';
  modos = MODOS;
  pisos = PISOS;
  azotea = AZOTEA;
  minutos = MINUTOS;
  guarda = ['tiempos', 'colina']; // dónde van, en la cuenta, los mejores tiempos y los regalos de hoy

  get d() { return this.frente.d.colina; }
  get t() { return this.frente.d.textos.colina; }

  empezar(j, p) {
    Object.assign(p, { fase: 'salida', vencidos: [], t0: 0, pisos: this.gentePorPiso(p) });
    this.pedir(j, p);
  }

  gentePorPiso(p) {
    return this.d.modos[p.modo].pisos.map((g) => g.map((e) => ({
      x: e.x, y: e.y, dir: e.dir, vista: e.vista, fuera: false, rival: { clase: e.clase, nombre: e.nombre, s: e.s, foto: e.foto, sets: this.rivales.fijos(e.sets, p.nivel) },
    })));
  }

  piso(j) { return this.pisos.indexOf(j.mapa); }

  ver(j, p, mapa, r) { if (this.pisos.includes(mapa)) r.extra = { cuadros: [[p.modo, 0, FILA]] }; }
  gente(p, mapa) { return (p.pisos?.[this.pisos.indexOf(mapa)] ?? []).map((g) => ({ x: g.x, y: g.y, dir: g.dir, s: g.rival.s })); }

  marcador(j, p) {
    if (!p.pisos) return null;
    const f = this.piso(j), van = p.pisos.flat().filter((g) => g.fuera).length;
    return {
      titulo: this.titulo, lineas: [this.modos[p.modo], j.mapa === this.azotea ? 'Azotea' : `Piso ${f + 1} de ${this.pisos.length}`, ...(p.tiempo ? [`Tiempo: ${enReloj(p.tiempo)}`] : []), `Vencidos: ${van}`],
      ...(p.t0 && !p.tiempo ? { cuenta: Date.now() - p.t0 } : {}),
    };
  }

  pedir(j, p) {
    this.refrescar(j);
    if (p.fase === 'salida') return this.esperar(j, p, [this.t.vamos]);
    if (p.fase === 'sala') return this.reta(j, p, p.contra, p.pisos[this.piso(j)][p.contra]);
    return undefined;
  }

  contesta(j, p, m) {
    if (p.fase === 'sala') this.acepta(j, p);
    else if (p.fase === 'salida') { Object.assign(p, { fase: 'libre', t0: Date.now() }); this.partidas.enviar(j); } else if (m.opcion === 1) this.salir(j, p, [this.t.gracias]);
    return true;
  }

  alPisar(j, p) {
    const f = this.piso(j);
    if (f < 0 || p.fase !== 'libre') return false;
    const ve = this.quienVe(j, p.pisos[f]);
    return ve ? this.reta(j, p, ve[0], p.pisos[f][ve[0]], ve[1]) : false;
  }

  alHablar(j, p, i) {
    if (p.fase !== 'libre') { this.pedir(j, p); return true; }
    if (j.mapa === this.azotea) return this.llego(j, p);
    const g = p.pisos[this.piso(j)]?.[i - HUECO];
    if (!g) return false;
    if (g.fuera) this.decir(j, [`${g.rival.nombre}: ${g.lamento}`]); else this.reta(j, p, i - HUECO, g);
    return true;
  }

  alBuscar(j, p) {
    if (p.fase !== 'libre') { this.pedir(j, p); return true; }
    this.esperar(j, p, [p.tiempo ? this.t.volver : '¿Dejas la carrera y regresas a la recepción?'], { opciones: ['NO', 'SÍ'] });
    return true;
  }

  alReanudar(j, p) { if (p.fase === 'perdida') this.salir(j, p, [this.t.pierde]); else this.pedir(j, p); }

  trasPelea(j, p, b, lado, gano) {
    p.equipo = b.equipoFinal(lado);
    if (!gano) { this.salir(j, p, [this.t.pierde]); return; }
    const g = p.pisos[this.piso(j)][p.contra];
    Object.assign(p, { fase: 'libre', rival: null });
    Object.assign(g, { fuera: true, lamento: this.rivales.lamento() });
    this.refrescar(j);
    this.decir(j, [`${g.rival.nombre}: ${g.lamento}`]);
  }

  // Con el dueño, en la azotea: se para el reloj
  llego(j, p) {
    const { t } = this, f = this.frente.de(j), [tiempos, regalos] = this.guarda;
    if (p.tiempo) { this.alBuscar(j, p); return true; }
    const falta = p.pisos.findIndex((g) => g.some((x) => !x.fuera));
    if (falta >= 0 && this.sitio !== 'colina') { this.decir(j, [`¡Eh, no vale saltarse a nadie! Te falta alguien en el piso ${falta + 1}.`]); return true; }
    p.tiempo = Math.max(1000, Math.min(TIEMPO_MAX, Date.now() - p.t0));
    const antes = f[tiempos][p.modo], mejor = !antes || p.tiempo < antes, dia = hoy(), textos = [t.dueno, `Tu tiempo: ${enReloj(p.tiempo)}.`];
    if (f[regalos].dia !== dia) f[regalos] = { dia, dados: [] };
    let fan = -1;
    if (f[regalos].dados.includes(p.modo)) textos.push(`(El regalo de este desafío ya te lo llevaste hoy.)`);
    else {
      f[regalos].dados.push(p.modo);
      textos.push(t.regalo);
      fan = textos.length;
      textos.push(...this.partidas.premio(j, this.premio(p)));
    }
    if (mejor) f[tiempos][p.modo] = p.tiempo;
    textos.push(mejor ? t.rapido : t.lento, t.despide);
    this.frente.guardar(j);
    this.juego.log?.(`${j.nombre} llega a la azotea de la ${this.titulo} (${this.modos[p.modo]}) en ${enReloj(p.tiempo)}`);
    this.partidas.enviar(j);
    this.decir(j, textos, fan >= 0 ? { fan: [fan, 370] } : {});
    return true;
  }

  premio(p) {
    const k = MINUTOS.findIndex((m) => p.tiempo < m * 60000);
    return k === 0 ? this.d.modos[p.modo].premio : this.d.premios[k < 0 ? MINUTOS.length - 1 : k - 1];
  }

  // A la recepción
  salir(j, p, textos) {
    p.fin = true;
    j.visto = null;
    this.partidas.terminar(j);
    this.juego.teletransportar(j, p.de.mapa, p.de.x, p.de.y, p.de.dir);
    this.decir(j, textos);
  }
}
