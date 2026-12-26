// Efectos sobre las capas del mapa 91.0. Sólo usa los atlas del cliente y la copa del torneo.
import { iconoObjeto } from './piezas.js';
import { dibujarTrofeo } from './coliseo.js';

const reducido = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const tau = Math.PI * 2;
const lamparas = [[26,39],[32,39],[26,46],[32,46],[24,32],[34,32],[23,35],[35,35],
  ...[49,52,54].flatMap(y=>[[27,y],[31,y]]),
  ...[20,26,31,37].flatMap(y=>[9,17,41,49].map(x=>[x,y]))];

function halo(g,x,y,r,color) {
  const grad = g.createRadialGradient(x,y,0,x,y,r);
  grad.addColorStop(0,color);
  grad.addColorStop(1,'transparent');
  g.fillStyle = grad;
  g.fillRect(x-r,y-r,r*2,r*2);
}

export class AmbienteIsla {
  entrar() {
    this.inicio = reducido() ? null : performance.now();
    this.copa ??= dibujarTrofeo(document.createElement('canvas'));
    this.corona ??= iconoObjeto(163);
    this.luz ??= iconoObjeto(392);
    this.prisma ??= iconoObjeto(291);
  }

  // Las gradas son decorativas. Los aficionados que hablan sí son NPC de mapa.
  publico(g,hoja,t,final) {
    if (!hoja) return;
    this.gente ??= hoja.sprites.filter(s=>s?.g>=6 && s.g<=50 && s.w===16 && s.h===32);
    if (!this.gente.length) return;
    for(let j=0;j<3;j++) for(let i=-11;i<=11;i++) {
      if (j===0 && Math.abs(i)<3) continue;
      const sp=this.gente[(i*17+323+j*61)%this.gente.length];
      const salto=t ? Math.max(0,Math.sin(i*.8+j+t*(final?10:5))) : 0;
      const y=305+19*j+Math.round(i*i*.47-salto*(final?6:3));
      g.drawImage(hoja.img,0,sp.y,16,32,464+i*16,y-32,16,32);
    }
  }

  // Sólo iluminación. El pavimento y los emblemas están en el mapa.
  pista(g,t) {
    for (const [i,color] of ['#0045fa7a','#9822f978','#00af8960','#ff7f086e'].entries()) {
      halo(g,i%2 ? 728 : 216,i<2 ? 376 : 552,87,color);
    }
    g.save();
    g.globalCompositeOperation='lighter';
    halo(g,472,440,80,'#ffcc5620');
    for (const [dx,dy] of [[4,5],[6,4],[7,3],[8,1],[8,-1],[7,-3],[6,-4],[4,-5]]) {
      for (const s of [-1,1]) {
        g.globalCompositeOperation='source-over';
        g.drawImage(this.prisma,464+16*s*dx,432+16*dy,16,16);
        g.globalCompositeOperation='lighter';
      }
    }
    for (let i=0;i<48;i++) {
      const a=tau*i/48;
      const r=18+3*Math.sin(6*a-t*4);
      halo(g,472+128*Math.cos(a),440+80*Math.sin(a),r,'#09bce742');
    }
    g.restore();
  }

  banderas(g,cx,cy) {
    g.save();
    g.translate(-cx,-cy);
    // Contraste de las banderas con la misma iluminación lateral que los finalistas.
    g.globalCompositeOperation='multiply';
    for(const [x,y] of [[10,17],[14,17],[42,17],[46,17],...[19,22,24,33,35,38].map(x=>[x,14+Math.round((x-29)**2/35)])]) {
      const azul = x < 29;
      g.fillStyle = azul ? '#477bffae' : '#ff3359ba';
      g.fillRect(x*16+3,y*16+18,16,12);
      halo(g,x*16+12,y*16+24,16,azul?'#0853ff85':'#ff164775');
    }
    g.restore();
  }

  dibujar(g,estado,cx,cy,ahora,final,campeon,retrato) {
    const t=reducido()?0:ahora/1000;
    g.save();
    g.translate(-cx,-cy);
    g.imageSmoothingEnabled=false;
    // Baño azul nocturno, más denso sobre el agua y al comenzar la final.
    const noche=g.createRadialGradient(472,459,84,472,459,441);
    noche.addColorStop(0,'#3e2b7218'); noche.addColorStop(.62,'#34217555');
    noche.addColorStop(.86,'#12145970'); noche.addColorStop(1,'#020f50d4');
    g.fillStyle=noche; g.fillRect(cx,cy,estado.cam.VW,estado.cam.VH);
    this.pista(g,t);
    this.publico(g,estado.hojaNpcs,t,final);
    halo(g,472,246,74,'#ffb117a0');
    g.drawImage(this.copa,452,219,40,50);
    // Fachadas y monumento.
    halo(g,339,663,57,'#13ffe972'); halo(g,596,663,57,'#ff9d3666');
    if(campeon) {
      const r=retrato(campeon);
      if(r?.img) {
        g.filter='grayscale(1) sepia(1) saturate(3.6) brightness(1.35)';
        g.drawImage(r.img,0,r.sy,16,32,524,625,24,48);
        g.filter='none';
        g.save(); g.filter='sepia(1) saturate(4) brightness(2.2)';
        g.drawImage(this.corona,526,631,20,20); g.restore();
      }
    } else g.drawImage(this.copa,524,637,24,30);
    if(final) {
      const velo=g.createRadialGradient(472,440,90,472,440,430);
      velo.addColorStop(0,'#08143400'); velo.addColorStop(1,'#030a3685');
      g.fillStyle=velo; g.fillRect(cx,cy,estado.cam.VW,estado.cam.VH);
    }
    for (const [a,b] of lamparas) {
      const x=a*16+8,y=b*16+2;
      g.drawImage(this.luz,x-10,y-11,20,20);
      g.globalCompositeOperation='lighter';
      halo(g,x,y,29+3*Math.sin(t*4+a+b),'#ff9429c9');
      g.globalCompositeOperation='source-over';
    }
    g.globalCompositeOperation='lighter';
    for (const x of [276,371,573,668]) {
      const destino=472+(x<472?-1:1)*(74+43*Math.sin(t*1.2+x));
      const y= x===276 || x===668 ? 246 : 214;
      const luz=g.createLinearGradient(x,y,destino,497);
      luz.addColorStop(0,'#fff5d349'); luz.addColorStop(.6,final?'#ffefdd13':'#b4daff12'); luz.addColorStop(1,'#7cdfff00');
      g.fillStyle=luz;
      g.beginPath(); g.moveTo(x-11,y); g.lineTo(x+11,y); g.lineTo(destino+60,497); g.lineTo(destino-60,497); g.fill();
      halo(g,x,y,37,'#ffd489c0');
      g.globalCompositeOperation='source-over';
      for(let i=-1;i<=1;i++) for(let j=0;j<2;j++) g.drawImage(this.luz,x+i*8-6,y+j*8-10,12,12);
      g.globalCompositeOperation='lighter';
      if(final) halo(g,destino,440,76,'#ffed9918');
    }
    for(let i=0;i<10;i++) {
      const a=t*.75+i*tau/10;
      halo(g,472+133*Math.cos(a),440+82*Math.sin(a),17,'#40eeff70');
    }
    for(const x of [344,616]) for(let i=0;i<14;i++) {
      const p=(t*1.3+i/14)%1;
      g.fillStyle='#62ffffb9';
      g.fillRect(x+13*p*Math.cos(i*4),550-26*Math.sin(p*Math.PI),2,3);
    }
    // Reflejos de los faroles junto al espigón, en grupos de píxeles.
    for (const lado of [-1,1]) for(let i=0;i<62;i++) {
      const x=472+lado*(54+10*Math.sin(356*i+t)+10*Math.cos(i*17));
      const y=802+i*1.7;
      g.globalAlpha=.27+.23*Math.sin(t*3+i*56);
      g.fillStyle=i%3?'#ffc054':'#ff794a';
      g.fillRect(Math.round(x),Math.round(y),2+i%7,1);
    }
    for(let i=0;i<220;i++) {
      const x=(i*503)%960,y=(i*173)%928;
      if (x>74 && x<870 && (y<784 || Math.abs(x-472)<50)) continue;
      const a=Math.sin(t*2+i*37);
      g.globalAlpha=.62*Math.max(0,a);
      g.fillStyle=i%5?'#69deff':'#ffe397';
      g.fillRect(x+a*6,y,9,1); g.fillRect(x+3+a*6,y-2,2,5);
    }
    g.restore();
  }
}

export function fuegos(raiz) {
  if (reducido()) return;
  const c=document.createElement('canvas');
  c.className='pirotecnia';
  raiz.append(c);
  const g=c.getContext('2d'), inicio=performance.now();
  c.width=Math.ceil(raiz.clientWidth/2); c.height=Math.ceil(raiz.clientHeight/2);
  const cuadro=ahora=>{
    const t=(ahora-inicio)/1000;
    if (t>4.5 || !c.isConnected) { c.remove(); return; }
    g.clearRect(0,0,c.width,c.height);
    for(let i=0;i<9;i++) {
      const p=t-i*.37;
      if(p<0 || p>1.3) continue;
      g.fillStyle=['#ffc84f','#82fff6','#ff597d','#fffacf'][i%4];
      g.globalAlpha=Math.min(1,(1.3-p)*2);
      for(let j=0;j<58;j++) {
        const a=j*tau/58,r=(1-Math.exp(-p*3))*(j%2?66:41);
        g.fillRect(c.width*(.12+(i*.47)%.75)+r*Math.cos(a),c.height*(.19+i%3*.11)+r*Math.sin(a)+p*p*29,2,2);
      }
    }
    requestAnimationFrame(cuadro);
  };
  requestAnimationFrame(cuadro);
}
