// Pulso para que el juego siga con la pestaña escondida: el navegador frena los temporizadores de la página en
// segundo plano, pero no los de un trabajador. juego.js avanza lo que falte con cada pulso si no hubo cuadros.
setInterval(() => postMessage(0), 100);
