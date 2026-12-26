// Isla Coliseo. Mismo tileset de la costa (26.14), construido con el lienzo
// estándar. La música, las animaciones y la división de capas las aporta la ROM.
export const CAMPO = { x: 7, y: 18, w: 45, h: 20 };
export const RINGS_DISENO = [
  { x: 23, y: 24, w: 13, h: 7 },
  ...[21, 32].flatMap(y => [10, 42].map(x => ({ x, y, w: 7, h: 5 }))),
];
// Para el editor (/isla): los rings y dónde se para cada peleador (como RINGS en servidor/coliseo.mjs), que no
// se tapen al pintar
export const GUIAS = RINGS_DISENO.map((r, i) => {
  const y = r.y + Math.floor(r.h / 2);
  return { ...r, nombre: ['GRAN RING', 'RING ZAFIRO', 'RING AMATISTA', 'RING JADE', 'RING ÁMBAR'][i], peleadores: [[r.x + 1, y], [r.x + r.w - 2, y]] };
});

// Suelos prestados de mapas existentes. Los bloques sólo aportan el acabado
// de la capa inferior. El lienzo costero conserva la física y las animaciones.
function pisosColiseo(L) {
  // Campos del Alto Mando. Conservamos sus franjas laterales y la Poké Ball.
  for (const [i, sala] of [75,77,78,76].entries()) {
    const {x,y} = RINGS_DISENO[i+1];
    const fila = sala === 78 ? 7 : 4;
    const filas = Array.from({length:6}, (_, j) =>
      [0,4,5,6,7,8,0].map(a => [a,fila+j]));
    L.pavimento('36.' + sala,x,y-.5,filas);
  }
  // Losas y mosaico de la sala del campeón. Dejamos libre el acceso sur.
  for(let j=-4;j<=4;j++) {
    const r = Math.round(8*Math.sqrt(1-(j/5.5)**2))-1;
    const fila = Array.from({length:2*r+1}, (_, k) => {
      const dx = k-r;
      if (Math.abs(dx)<=1 && j>=-2 && j<=1) return [6+dx,9+j];
      if (Math.abs(j)===4) return [dx===-r ? 3 : dx===r ? 9 : 6, j<0 ? 6 : 11];
      return [4,8];
    });
    L.pavimento('36.79',29-r,27+j,[fila]);
  }
  // Escalera de Ciudad Colosalia y alfombra del casino de Malvalona.
  const repetir = (n, xs, y) => Array.from({length:n}, () => xs.map(x => [x,y]));
  L.pavimento('16.9',27,32,repetir(6,[3,4,5,6,7],6));
  L.pavimento('10.3',28,38,repetir(9,[1,2,3],3));
  for (const x of [27,31]) L.pavimento('36.79',x,38,repetir(9,[x===27?5:7],14));
}

// Donde te deja el barco (los transportes coliseo-barco de proyectos/<región>.json)
export const LLEGADA = { x: 29, y: 50 };

// Paso 1 de la isla nueva: la tierra (pasto con playa alrededor) y el muelle de madera hasta donde llega el barco.
// Lo demás (rings, gradas, edificios, árboles...) lo pinta el usuario en el editor (/isla).
export const ISLA = { cx: 29.5, cy: 29, rx: 25.5, ry: 19 }; // una elipse con la orilla un poco irregular
export function esTierra(x, y) {
  const dx = (x + 0.5 - ISLA.cx) / ISLA.rx, dy = (y + 0.5 - ISLA.cy) / ISLA.ry;
  const a = Math.atan2(dy, dx);
  const r = 1 + 0.02 * Math.sin(5 * a + 0.7) + 0.015 * Math.sin(7 * a + 1.9);
  return dx * dx + dy * dy <= r * r;
}
export const MUELLE = { x: 28, ancho: 3, hasta: 54 }; // las tablas (x 28 a 30) bajan de la orilla hasta la fila 54
const PLAYA = 2; // casillas de arena entre el mar y el pasto
function islaYMuelle(L) {
  for (let y = 0; y < L.alto; y++) for (let x = 0; x < L.ancho; x++) {
    if (!esTierra(x, y)) continue;
    let adentro = true;
    for (let j = -PLAYA; j <= PLAYA && adentro; j++) for (let i = -PLAYA; i <= PLAYA; i++) if (!esTierra(x + i, y + j)) { adentro = false; break; }
    if (adentro) L.libre(x, y, 1, 1, 0x3000 | 0x001); // pasto
    else L.arena(x, y, 1, 1); // playa: la orilla con el mar sale sola al terminar
  }
  // el muelle empieza en la última fila de tierra (sobre la arena) y baja por el mar
  const { x, ancho, hasta } = MUELLE;
  let desde = hasta;
  while (desde > 0 && Array.from({ length: ancho }, (_, i) => esTierra(x + i, desde - 1)).some((t) => !t)) desde--;
  desde--;
  for (let y = desde; y <= hasta; y++) {
    L.libre(x, y, ancho, 1, 0x3000 | 0x286); // tablas
    for (const b of [x - 1, x + ancho]) if (!esTierra(b, y)) L.llenar(b, y, 1, 1, 0x3400 | 0x287, 9); // bordes (no se pisan)
  }
}

// Los que hacen funcionar el torneo (el servidor los busca por su marca): la RECEPCIONISTA, la ENFERMERA, el ÁRBITRO y
// el MARINERO que te regresa. Se mueven aquí; en el editor (/isla) se ven para pintar alrededor de ellos.
const puesto = (L,x,y,s,texto,extra,dir=1) => L.npc(x,y,s,[texto],{mov:'quieto',dir,extra});
function personal(L) {
  puesto(L,37,42,83,'¿Quieres ver el torneo o inscribirte?',{coliseo:'recepcion'});
  puesto(L,21,42,58,'Curo a tus POKéMON.',{enfermera:true});
  puesto(L,29,23,129,'¡Bienvenidos al Gran Ring!',{coliseo:'arbitro'});
  puesto(L,30,54,49,'¿Volvemos a tu región? ¡Sube!',{coliseo:'barco'},2);
}

// La isla de antes: gradas, rings con pisos prestados de otros mapas, jardines, muelle, aficionados y letreros. Ya no se
// dibuja (el usuario pinta la suya desde cero en el editor, /isla). Para volver a ella: en dibujar, islaAnterior(L) en
// vez de L.mar(...) y personal(L), y adornos: true.
export function islaAnterior(L) {
  {
    // Elevación uniforme para cruzar entre los pisos sin saltos de nivel.
    const suelo = (x,y,w,h,id = 0x109) => L.libre(x,y,w,h,0x3000 | id);
    const fijo = (x,y,w,h,id) => L.llenar(x,y,w,h,0x3400 | id,9);
    const piezas = (x,y,filas) => filas.forEach((f,j) => f.forEach((id,i) => fijo(x+i,y+j,1,1,id)));
    // Paño sobre piedra, en vez del modelo con fondo de océano.
    const bandera = (x,y) => piezas(x,y,[[4,4],[0x39e,0x39f]]);
    const arbol = (x,y) => piezas(x,y,[[0x01e,0x01f],[0x026,0x027]]);
    const flores = (x,y,w) => fijo(x,y,w,1,4);
    const poste = (x,y) => fijo(x,y,1,1,0x3fd);
    L.mar(0,0,60,58);
    pisosColiseo(L);
    for (const [y,w,h] of [[13,21,2],[15,37,2],[17,45,3],[20,49,18],[38,45,3],[41,37,3],[44,31,3],[47,23,2]]) {
      const x = 29 - (w-1)/2;
      L.arena(x,y,w,h);
      fijo(x+1,y+1,w-2,h-1,1);
    }
    // Acantilados y arrecifes de la costa. Conservamos la animación del
    // océano del tileset primario y los remates de roca bajo el paseo.
    fijo(6,21,1,16,0x073);
    fijo(52,21,1,16,0x075);
    for (const [x,y,w] of [[11,40,6],[42,40,6],[15,46,3],[41,46,3],[19,48,8],[32,48,9]]) {
      fijo(x,y,w,1,0xa9); fijo(x,y+1,w,1,0x189);
    }
    for (const [x,y] of [[4,18],[53,18],[3,32],[54,32],[8,41],[49,41],[15,48],[42,48],[20,50],[37,50]]) {
      piezas(x,y,[[0x150,0x151],[0x158,0x159]]);
    }
    // Macizos altos que cierran el fondo del graderío.
    for (const x of [14,16,18,20,22,24,33,35,37,39,41,43]) arbol(x,15);
    for (const x of [19,21,23,25,31,33,35,37]) arbol(x,13);
    for (const x of [9,41]) flores(x,16,9);
    for (const x of [10,12,14,16,40,42,44,46,48]) arbol(x,17);
    // El borde de arena del norte sólo es decorativo.
    for (let y=13;y<=20;y++) for (let x=0;x<60;x++) {
      if (L.t(x,y) === 4) fijo(x,y,1,1,0x124);
    }
    // Terrazas y paseo que rodea a los cinco rings.
    suelo(8,20,43,19);
    suelo(17,39,25,7);
    suelo(21,45,17,2);
    suelo(27,47,5,2);
    for (const x of [7,50]) {
      for (let y=18;y<39;y+=2) arbol(x,y);
      flores(x,39,2);
    }
    for (const x of [9,41]) {
      fijo(x,19,9,1,0x3c1);
      for (const dx of [1,5]) { bandera(x+dx,17); fijo(x+dx,19,1,1,0x3f9); }
    }
    // Tribuna en herradura: muros, escalones y el arco del pabellón dorado.
    for (let x=18;x<=40;x++) {
      const d=Math.abs(x-29), y=16+Math.round(d*d/35);
      fijo(x,y,1,1,0x3c1);
      fijo(x,y+1,1,5,0xcf);
      fijo(x,y+6,1,1,0x3d1);
      if (d>=9) fijo(x,y+7,1,3,0x3ca);
    }
    for (const x of [19,22,24,33,35,38]) bandera(x,14+Math.round((x-29)**2/35));
    for (let j=0;j<6;j++) for (let i=0;i<5;i++) fijo(27+i,12+j,1,1,0x20b+i+8*j);
    // Escalinata y friso de entrada al Gran Ring.
    for (let j=0;j<6;j++) {
      const r=3+Math.floor(j/2);
      suelo(29-r,32+j,2*r+1,1,0xcf);
      for (const x of [28-r,30+r]) poste(x,32+j);
    }
    for (let j=-5;j<=5;j++) {
      const r=Math.round(8*Math.sqrt(1-(j/5.5)**2));
      suelo(29-r,27+j,2*r+1,1,0x109);
      for (let i=-r;i<=r;i++) {
        if (Math.abs(i)===r || Math.abs(j)===5) {
          if (j===5 && Math.abs(i)<=3) continue;
          fijo(29+i,27+j,1,1,0x3c5+(i&1)+(j&1)*8);
        }
      }
    }
    for (const x of [20,37]) {
      piezas(x,25,[[0x39e,0x39f],[0x3fd,0x066]]);
      flores(x,31,2);
      piezas(x,33,[[0x188,0x189,0x18a],[0x190,0x170,0x192],[0x198,0x199,0x19a]]);
    }
    // Las cuatro canchas abren por el centro de cada costado.
    for (const r of RINGS_DISENO.slice(1)) {
      const {x,y,w,h}=r;
      for(let i=0;i<w;i++) for(let j=0;j<h;j++) suelo(x+i,y+j,1,1,0x3c5+(i%2)+8*(j%2));
      for(const a of [x-1,x+w]) for(const b of [y-1,y+h]) poste(a,b);
      for(const a of [x,x+4]) {
        fijo(a,y-1,3,1,0x066);
        fijo(a,y+h,3,1,0x066);
        flores(a,y+h+1,3);
      }
    }
    // Setos, costa y jardines bajos.
    for(const x of [9,41]) {
      flores(x,39,9);
      for(const a of [x+2,x+4,x+6]) arbol(a,40);
    }
    for(const x of [15,17,19,37,39,41]) arbol(x,44);
    for(const x of [18,32]) {
      flores(x,46,9);
      fijo(x,47,9,1,0x3d1);
    }
    suelo(28,33,3,14,0x109);
    for (const x of [18,39]) {
      arbol(x,27); flores(x,29,2);
      arbol(x,35); flores(x,37,2);
    }
    for (const x of [15,41]) arbol(x,41);
    for (const x of [18,39]) flores(x,44,2);
    for (const x of [13,43]) arbol(x,42);
    for (const x of [17,42]) arbol(x,42);
    for (const x of [24,33]) flores(x,39,2);
    for(const x of [26,32]) for(const y of [39,46]) poste(x,y);
    // Mostradores: tejados de Centro y Tienda y columnas del pabellón.
    for(const [x,techo] of [[21,0x48],[37,0x28]]) {
      for(let j=0;j<2;j++) for(let i=0;i<4;i++) fijo(x-2+i,39+j,1,1,techo+i+j*8);
      if (techo === 0x28) fijo(x,39,1,1,0x29);
      fijo(x-2,41,1,2,0x2a8);
      fijo(x+1,41,1,2,0x2a8);
      fijo(x-1,41,2,1,0x286);
      fijo(x-1,42,1,1,0x358);
      suelo(x,42,1,1,0x286);
      for(const a of [x-3,x+2]) flores(a,42,1);
    }
    piezas(32,41,[[0x3c0,0x3c1,0x3c2],[0x3d0,0x3d1,0x3d2]]);
    L.leyenda(33,42,'MONUMENTO A LOS CAMPEONES\nSalón de la Fama y clasificación histórica con la tecla J.');
    // Los destinos de los tres transportes siguen en (29,50).
    for(let y=48;y<=54;y++) {
      suelo(28,y,3,1,0x286);
      fijo(27,y,1,1,0x287);
      fijo(31,y,1,1,0x287);
    }
    L.leyenda(31,49,'MUELLE DE LA ISLA COLISEO\nEl marinero te devuelve a tu región.');
    personal(L);
    for(const [x,y,s,t] of [
      [10,29,26,'¡Vamos! ¡Ese POKéMON está que arde!'],[48,29,47,'Vine desde muy lejos para ver la final.'],
      [23,37,14,'¡Que gane el mejor!'],[35,37,33,'Yo apuesto por el del Gran Ring.'],
      [24,44,20,'¡Uuuh! ¡Qué golpe!'],[35,45,50,'Cuando sea campeona, mi nombre irá en el monumento.'],
      [26,42,7,'Llegué en barco desde mi región. Solo dejan venir a los campeones de la LIGA.'],
      [31,45,47,'¡El agua de la isla es cristalina!'],
    ]) puesto(L,x,y,s,t,{},x<29?4:3);
  }
}

export default {
  n: 0, clave: 'isla-coliseo', lugar: 'isla-coliseo', nombre: 'Isla Coliseo', base: '26.14',
  ancho: 60, alto: 58, musica: 433, fuera: 'mar', region: 'coliseo',
  // se pinta a mano en el editor (/isla): herramientas/disenos/isla-coliseo.pintado.json
  pintable: true, guias: GUIAS, llegada: LLEGADA,
  piezasExtra: [0x199], // de la fuente de la isla de antes: no sale en ningún mapa de la ROM, pero que siga en la paleta
  // adornos: el público de las gradas y las luces de publico/isla.js, hechos para la isla de antes (islaAnterior)
  adornos: false,
  dibujar(L) {
    L.mar(0, 0, 60, 58);
    islaYMuelle(L); // la tierra y el muelle; lo demás lo pinta el usuario
    personal(L);
  },
};
