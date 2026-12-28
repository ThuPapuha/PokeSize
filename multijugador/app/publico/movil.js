// El mando está fuera de #pantalla para que tocarlo conserve el foco de la ventana activa.
const $ = (id) => document.getElementById(id);
export const completa = () => Boolean(document.fullscreenElement || document.webkitFullscreenElement);

function reflejarPantalla() {
  const boton = $('ampliar'), activa = completa();
  boton.setAttribute('aria-pressed', String(activa));
  boton.title = activa ? 'Salir de pantalla completa' : 'Entrar en pantalla completa';
  boton.setAttribute('aria-label', boton.title);
  boton.querySelector('span').textContent = activa ? 'Salir' : 'Pantalla';
}
let aviso;
export async function pantallaCompleta() {
  const html = document.documentElement;
  const salir = completa();
  const accion = salir ? document.exitFullscreen || document.webkitExitFullscreen
    : html.requestFullscreen || html.webkitRequestFullscreen;
  const mensaje = $('aviso-pantalla');
  mensaje.hidden = true;
  try {
    if (!accion) throw Error();
    await accion.call(salir ? document : html);
    reflejarPantalla();
  } catch {
    mensaje.textContent = salir ? 'Usa la opción de salir de pantalla completa del navegador.'
      : 'No se pudo ampliar la pantalla. En iPhone, abre Safari, toca Compartir y elige Agregar a Inicio. Abre el juego desde ese icono.';
    mensaje.hidden = false;
    clearTimeout(aviso);
    aviso = setTimeout(() => { mensaje.hidden = true; }, 8000);
  }
}

export function direccionEn(x, y, ancho, alto) {
  const dx = x / ancho - .5, dy = y / alto - .5;
  if (Math.max(Math.abs(dx), Math.abs(dy)) < .105 || Math.max(Math.abs(dx), Math.abs(dy)) > .7) return '';
  if (Math.abs(dx) > Math.abs(dy)) return dx < 0 ? 'Left' : 'Right';
  return dy < 0 ? 'Up' : 'Down';
}

export function instalarMando({ pulsar, soltar, limpiar }) {
  const pad = $('cruceta'), menu = $('ver-menu'), correr = $('correr');
  const pantalla = $('pantalla'), mando = $('mando'), barra = $('menu-mmo');
  const tactil = matchMedia('(pointer: coarse), (max-width: 700px)');
  let jugando = false, carrera = false, dedo = null, dir = '', codigo = '', timer;
  function desplegar(valor) {
    pantalla.classList.toggle('ver-menu', valor);
    menu.setAttribute('aria-expanded', String(valor));
  }
  function dirigir(nueva) {
    if (dir === nueva) return;
    clearTimeout(timer);
    if (codigo) soltar(codigo);
    dir = nueva;
    codigo = '';
    for (const b of pad.children) b.classList.toggle('pulsado', b.dataset.dir === dir);
    if (!dir) return;
    const tecla = 'Arrow' + dir;
    codigo = pulsar(tecla, false);
    // El mapa avanza mientras se sostiene. Repetir solo para navegar en listas y combates.
    const repetir = () => {
      if (!dir) return;
      const otra = pulsar(tecla, true);
      if (otra !== codigo) { soltar(codigo); codigo = otra; }
      timer = setTimeout(repetir, 140);
    };
    timer = setTimeout(repetir, 400);
  }
  function detener() {
    dedo = null;
    dirigir('');
    limpiar();
    desplegar(false);
  }
  function mover(e) {
    if (e.pointerId !== dedo) return;
    const r = pad.getBoundingClientRect();
    dirigir(direccionEn(e.clientX - r.left, e.clientY - r.top, r.width, r.height));
  }
  pad.addEventListener('pointerdown', e => {
    if (dedo !== null || e.button !== 0) return;
    e.preventDefault();
    dedo = e.pointerId;
    pad.setPointerCapture(dedo);
    mover(e);
  });
  pad.addEventListener('pointermove', mover);
  for (const tipo of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    pad.addEventListener(tipo, e => {
      if (e.pointerId !== dedo) return;
      dedo = null;
      dirigir('');
    });
  }
  pad.addEventListener('click', e => {
    const d = e.target.dataset.dir;
    if (e.detail === 0 && d) { dirigir(d); dirigir(''); }
  });
  mando.addEventListener('contextmenu', e => e.preventDefault());
  for (const b of mando.querySelectorAll('[data-codigo]')) {
    b.addEventListener('click', () => {
      b.blur();
      if (b.id === 'pulsar-b' && pantalla.classList.contains('ver-menu')) return desplegar(false);
      desplegar(false);
      const c = pulsar(b.dataset.codigo, false);
      soltar(c);
    });
  }
  // Correr se prende y se apaga con un toque: este botón, o Shift o X en el teclado (devuelve cómo quedó)
  function alternarCarrera() {
    carrera = !carrera;
    correr.setAttribute('aria-pressed', String(carrera));
    return carrera;
  }
  correr.addEventListener('click', () => { alternarCarrera(); correr.blur(); });
  menu.addEventListener('click', () => {
    if (!pantalla.classList.contains('en-dialogo')) desplegar(!pantalla.classList.contains('ver-menu'));
    menu.blur();
  });
  barra.addEventListener('click', () => desplegar(false));
  pantalla.addEventListener('pointerdown', e => {
    if (!barra.contains(e.target)) desplegar(false);
  }, true);
  $('ampliar').addEventListener('click', () => { $('ampliar').blur(); pantallaCompleta(); });
  for (const tipo of ['fullscreenchange','webkitfullscreenchange']) document.addEventListener(tipo, reflejarPantalla);
  reflejarPantalla();
  function ajustar() {
    const usar = tactil.matches || navigator.maxTouchPoints > 0;
    document.body.classList.toggle('tactil', usar);
    document.body.classList.toggle('con-mando', usar && jugando);
    detener();
  }
  tactil.addEventListener('change', ajustar);
  window.addEventListener('blur', detener);
  window.addEventListener('orientationchange', detener);
  document.addEventListener('visibilitychange', detener);
  document.addEventListener('focusin', e => {
    if (e.target.matches('input,textarea,select')) detener();
  });
  // Safari y algunos navegadores superponen el teclado al área visible.
  function ajustarTeclado() {
    const vv = window.visualViewport;
    const abre = vv && vv.scale === 1 && window.innerHeight - vv.height > 110;
    if (abre) document.body.style.height = vv.height + 'px';
    else document.body.style.removeProperty('height');
    document.body.classList.toggle('con-teclado', Boolean(abre));
  }
  window.visualViewport?.addEventListener('resize', ajustarTeclado);
  ajustar();
  return {
    corre: () => carrera,
    alternarCarrera,
    actualizar(activo, combate) {
      if (jugando !== activo) { jugando = activo; ajustar(); }
      if ($('especial').hidden === combate) { $('especial').hidden = !combate; correr.hidden = combate; }
      if (pantalla.classList.contains('ver-menu') && pantalla.classList.contains('en-dialogo')) desplegar(false);
    },
  };
}
