// Los mensajes del servidor, en orden. La 'bienvenida' tarda (hay que bajar el mapa donde te quedaste) y justo detrás
// llegan más: qué MO puedes usar, si llevas la BICI, la escena que empieza... Si se atendieran antes, la bienvenida los
// borraría al terminar (y te quedabas sin SURF ni BICI hasta cambiar el equipo): esperan a que acabe.
export function enOrden(recibir, vigente = () => true) {
  let cola = null;
  return async function llega(m) {
    if (cola) { cola.push(m); return; }
    if (m.t !== 'bienvenida') { recibir(m); return; }
    const espera = cola = [];
    try { await recibir(m); } finally {
      cola = null;
      if (vigente()) for (const x of espera) llega(x);
    }
  };
}
