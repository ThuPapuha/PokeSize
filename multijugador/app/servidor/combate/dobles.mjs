import { Batalla } from './motor.mjs';
import { OBJETIVO } from './datos.mjs';

const trucos = ['mega','tera','dinamax','z'];
// Dos puestos por entrenador, con reservas, clima, objetos y mecánicas compartidos.
// activo apunta al puesto que está tomando una decisión o ejecutando una acción.
export class BatallaDoble extends Batalla {
  constructor(op) {
    super(op);
    for (const l of this.lados) {
      if (l.equipo.length < 2) throw Error('Faltan Pokémon para dobles');
      l.puestos = [0,1];
    }
  }

  pareja(i) { const l = this.lados[i]; return l.puestos.map(k => l.equipo[k]); }
  enCampo() { return [...this.pareja(0), ...this.pareja(1)]; }
  reservas(l) { return l.equipo.flatMap((p,k) => p.ps && !l.puestos.includes(k) ? [k] : []); }
  situar(i, puesto) {
    const l = this.lados[i];
    const vivos = this.pareja(i);
    if (!vivos[puesto]?.ps) puesto = vivos.findIndex(p => p.ps);
    l.activo = l.puestos[Math.max(0,puesto)];
  }
  entrar(i, k) {
    const l = this.lados[i];
    l.puestos[l.puestos.indexOf(l.activo)] = k;
    super.entrar(i,k);
  }
  iniciar() {
    for (const l of this.lados) for (const k of l.puestos) {
      l.activo = k;
      this.entrar(l.i,k);
    }
    this.alEntrar(this.enCampo().sort((a,b) => this.velocidad(b)-this.velocidad(a)));
    this.nuevoTurno();
    return this.sacarEventos();
  }
  nuevoTurno() {
    super.nuevoTurno();
    for (const l of this.lados) {
      l.ordenes = [];
      l.pendientes = this.pareja(l.i).flatMap((p,k) => p.ps ? [k] : []);
      this.situar(l.i,0);
    }
  }
  estado() {
    const s = super.estado();
    s.doble = true;
    for (const l of this.lados) s.lados[l.i].pareja = this.pareja(l.i).map(p => this.publico(p));
    return s;
  }
  peticion(i) {
    if (!this.espera.includes(i)) return null;
    const l = this.lados[i], puesto = l.pendientes[0];
    l.activo = l.puestos[puesto];
    this.situar(1-i,0);
    const pide = super.peticion(i);
    pide.puesto = puesto;
    pide.nombre = this.datos.nombreEspecie(this.activo(i).especie);
    for (const [k,p] of pide.equipo.entries()) {
      p.activo = l.puestos.includes(k);
      p.ok = p.ps > 0 && !p.activo && !l.ordenes.some(x => x.a.tipo === 'cambio' && x.a.i === k);
    }
    for (const truco of trucos) if (l.ordenes.some(x => x.a[truco])) pide[truco] = truco === 'tera' ? null : false;
    const rivales = this.pareja(1-i);
    pide.objetivos = rivales.map(r => r.ps ? this.datos.nombreEspecie(r.especie) : null);
    for (const m of pide.movs ?? []) {
      const d = this.datos.mov(m.id);
      m.ambos = rivales.map(r => r.ps ? this.eficaciaVista(this.activo(i),r,d) : null);
      m.dirigido = !(d.o & (OBJETIVO.USUARIO | OBJETIVO.AMBOS | OBJETIVO.TODOS)) && ![1,64,128,256].includes(d.o);
    }
    return pide;
  }
  elegir(i,a) {
    const pide = this.peticion(i);
    if (!pide) return { error:'Ahora no te toca elegir.' };
    const l = this.lados[i];
    if (a.tipo === 'rendirse') {
      this.terminar(1-i,'rendicion');
      return { eventos:this.sacarEventos() };
    }
    if (!['mov','cambio'].includes(a.tipo)) return { error:'Acción no disponible.' };
    if (a.tipo === 'cambio' && !pide.equipo[a.i]?.ok) return { error:'Elige otro Pokémon de reserva.' };
    if (a.objetivo != null && !pide.objetivos[a.objetivo]) return { error:'Ese objetivo ya no está.' };
    if (trucos.some(k => a[k] && l.ordenes.some(x => x.a[k]))) return { error:'Ya elegiste esa mecánica.' };
    const error = this.validar(i,a);
    if (error) return { error };
    l.ordenes.push({ a, p:this.activo(i), puesto:l.pendientes.shift() });
    if (l.pendientes.length) return { siguiente:true };
    this.espera = this.espera.filter(x => x !== i);
    if (this.espera.length) return { eventos:null };
    this.resolverDobles();
    return { eventos:this.sacarEventos() };
  }
  // Los movimientos de área gastan PP una vez. Cada objetivo resuelve su propia precisión y protección.
  resolverMovimiento(p,uso) {
    if (uso.max || uso.z || !(uso.objetivo & (OBJETIVO.AMBOS|OBJETIVO.TODOS))) return super.resolverMovimiento(p,uso);
    const blancos = this.pareja(1-p.lado).filter(x => x.ps);
    if (uso.objetivo & OBJETIVO.TODOS) blancos.push(...this.pareja(p.lado).filter(x => x !== p && x.ps));
    let acierto = false;
    for (const r of blancos) {
      if (p.ps <= 0) break;
      if (r.lado !== p.lado) this.lado(r).activo = this.lado(r).equipo.indexOf(r);
      const poder = blancos.length > 1 && uso.poder > 1 ? Math.floor(uso.poder*.75) : uso.poder;
      if (super.resolverMovimiento(p,{...uso,poder},r)) acierto = true;
    }
    return acierto;
  }
  // Ida y Vuelta y similares deben completar los efectos del golpe antes de retirar al atacante.
  pivotar(p) { this.pivote = p; }
  resolverDobles() {
    const ordenes = this.lados.flatMap(l => l.ordenes);
    for (const {a,p} of ordenes.filter(x => x.a.tipo === 'cambio')) {
      this.lado(p).activo = this.lado(p).equipo.indexOf(p);
      this.situar(1-p.lado,0);
      this.cambiar(p.lado,a.i);
    }
    if (this.revisarFin()) return;
    if (this.fase !== 'reemplazo') {
      const cola = ordenes.filter(x => x.a.tipo === 'mov');
      const situar = ({p,puesto,a}) => {
        this.situar(p.lado,puesto);
        this.situar(1-p.lado,a.objetivo ?? 0);
      };
      for (const x of cola) {
        situar(x);
        const {p,a} = x;
        if (a.mega) this.megaevolucionar(p);
        if (a.tera) this.teracristalizar(p);
        if (a.dinamax) this.dinamaximizar(p);
        x.uso = this.usoMax(p,this.prepararUso(p,a));
        x.pr = this.prioridad(p,x.uso);
        x.vel = this.velocidad(p);
        x.suerte = this.azar.siguiente();
        x.garra = Number(this.obj(p) === 'Quick Claw' && this.azar.prob(20));
        if (x.uso.base.en === 'Focus Punch' && !x.uso.z && !x.uso.max) p.v.enfocado = true;
      }
      cola.sort((a,b) => b.pr-a.pr || b.garra-a.garra || (this.campo.espacioRaro ? a.vel-b.vel : b.vel-a.vel) || a.suerte-b.suerte);
      if (cola.length) cola[0].p.v.primero = true;
      for (const x of cola) {
        const {p,a,uso} = x;
        situar(x);
        if (!p.ps || this.activo(p.lado) !== p) continue;
        p.v.movio = this.turno;
        this.enAccion = true;
        try { this.ejecutar(p,uso,a); } finally { this.enAccion = false; }
        this.procesarDebilitados();
        if (this.pivote) {
          const sale = this.pivote, l = this.lado(sale), k = this.reservas(l)[0];
          this.pivote = null;
          if (sale.ps && sale === this.activo(l.i) && k !== undefined) this.cambiar(l.i,k);
        }
        this.ev.push({ e:'parejas', estado:this.estado() });
        if (this.fase === 'fin' || this.revisarFin()) return;
      }
      this.finDeTurno();
      if (this.revisarFin()) return;
    }
    this.espera = [];
    for (const l of this.lados) {
      l.ordenes = [];
      l.pendientes = this.pareja(l.i).flatMap((p,k) => p.ps ? [] : [k]).slice(0,this.reservas(l).length);
      if (l.pendientes.length) this.espera.push(l.i);
      this.situar(l.i,0);
    }
    if (this.espera.length) this.fase = 'reemplazo';
    else this.nuevoTurno();
  }
}
